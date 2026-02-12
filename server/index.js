import express from 'express';
import { WebSocketServer } from 'ws';
import { promises as fs, watch as fsWatch } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import crypto from 'crypto';

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = 3848;
const SESSIONS_DIR = join(os.homedir(), '.omc', 'sessions');
const WORKTREE_DIR = join(os.homedir(), '.cc-worktrees');

app.use(express.json());

// Ensure sessions directory exists
await fs.mkdir(SESSIONS_DIR, { recursive: true });

// WebSocket server
const server = app.listen(PORT, () => {
  console.log(`CC Control Tower server running on port ${PORT}`);
  console.log(`Watching sessions directory: ${SESSIONS_DIR}`);
});

const wss = new WebSocketServer({ server, path: '/ws' });

// Broadcast to all connected WebSocket clients
function broadcast(data) {
  const message = JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) { // OPEN
      client.send(message);
    }
  });
}

// Watch sessions directory for changes using native fs.watch
// (chokidar 4.x is broken on macOS — doesn't detect file changes)
async function readSessionFile(filePath) {
  try {
    const content = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(content);
  } catch {
    return null;
  }
}

// Track known session IDs so we can detect adds vs updates vs removes
const knownSessions = new Set();

// Initial scan
const existingFiles = await fs.readdir(SESSIONS_DIR);
for (const f of existingFiles) {
  if (f.startsWith('session-') && f.endsWith('.json')) {
    const match = f.match(/^session-(.+)\.json$/);
    if (match) knownSessions.add(match[1]);
  }
}

const watcher = fsWatch(SESSIONS_DIR, async (eventType, filename) => {
  if (!filename || !filename.startsWith('session-') || !filename.endsWith('.json')) return;

  const filePath = join(SESSIONS_DIR, filename);
  const match = filename.match(/^session-(.+)\.json$/);
  if (!match) return;
  const sessionId = match[1];

  const session = await readSessionFile(filePath);

  if (session) {
    if (knownSessions.has(sessionId)) {
      broadcast({ type: 'session_updated', session });
    } else {
      knownSessions.add(sessionId);
      broadcast({ type: 'session_added', session });
    }
  } else {
    // File was deleted or unreadable
    if (knownSessions.has(sessionId)) {
      knownSessions.delete(sessionId);
      broadcast({ type: 'session_removed', sessionId });
    }
  }
});

// Helper: Read all session files
async function getAllSessions() {
  const files = await fs.readdir(SESSIONS_DIR);
  const sessionFiles = files.filter((f) => f.startsWith('session-') && f.endsWith('.json'));

  const sessions = await Promise.all(
    sessionFiles.map(async (file) => {
      try {
        const content = await fs.readFile(join(SESSIONS_DIR, file), 'utf-8');
        return JSON.parse(content);
      } catch (err) {
        console.error(`Failed to read session file ${file}:`, err);
        return null;
      }
    })
  );

  return sessions.filter((s) => s !== null);
}

// Helper: Spawn iTerm2 tab with Claude and capture tty
async function spawnITermTab(sessionId, projectPath, prompt) {
  const sessionFile = join(SESSIONS_DIR, `session-${sessionId}.json`);
  const ccUpdatePath = join(__dirname, '..', 'scripts', 'cc-update.sh');

  // Write a launcher script — avoids ALL quoting issues
  const launcherPath = join(SESSIONS_DIR, `_launch-${sessionId}.sh`);

  // Write system prompt to a separate file (clean, no quoting issues)
  const sysPromptPath = join(SESSIONS_DIR, `_sysprompt-${sessionId}.txt`);
  const sysPromptLines = [
    `CC CONTROL TOWER SESSION: ${sessionId}`,
    ``,
    `You MUST update your session status after every significant action by running this Bash command:`,
    `${ccUpdatePath} ${sessionId} STATUS "TASK_DESCRIPTION" PROGRESS`,
    ``,
    `Examples:`,
    `  ${ccUpdatePath} ${sessionId} in_progress "Reading project files" 10`,
    `  ${ccUpdatePath} ${sessionId} in_progress "Implementing auth flow" 50`,
    `  ${ccUpdatePath} ${sessionId} waiting_for_input "Need clarification on DB choice" 45`,
    `  ${ccUpdatePath} ${sessionId} done "All tasks complete" 100`,
    ``,
    `Status values: in_progress, waiting_for_input, blocked, done, error`,
    `Progress: 0-100 (estimate based on work completed)`,
    ``,
    `Run your FIRST update immediately when you start working. Do not skip updates.`,
  ].join('\n');
  await fs.writeFile(sysPromptPath, sysPromptLines);

  const launcherScript = `#!/bin/bash
export CC_SESSION_ID="${sessionId}"
cd "${projectPath}"
SYS_PROMPT=$(cat "${sysPromptPath}")
exec claude --append-system-prompt "$SYS_PROMPT" ${JSON.stringify(prompt)}
`;
  await fs.writeFile(launcherPath, launcherScript, { mode: 0o755 });

  const scriptPath = join(SESSIONS_DIR, `_spawn-${sessionId}.scpt`);
  const script = `
tell application "iTerm"
  activate
  tell current window
    create tab with default profile
    tell current session of current tab
      write text "'${launcherPath}'"
      return tty
    end tell
  end tell
end tell
`;
  await fs.writeFile(scriptPath, script);
  try {
    const { stdout } = await execAsync(`osascript '${scriptPath}'`);
    const tty = stdout.trim();
    // Save the tty to the session file so we can find it later
    if (tty) {
      const sessionPath = join(SESSIONS_DIR, `session-${sessionId}.json`);
      try {
        const content = await fs.readFile(sessionPath, 'utf-8');
        const data = JSON.parse(content);
        data.tty = tty;
        await fs.writeFile(sessionPath, JSON.stringify(data, null, 2));
      } catch { /* session file might not exist yet */ }
    }
    return tty;
  } finally {
    fs.unlink(scriptPath).catch(() => {});
  }
}

// Helper: Focus iTerm2 tab by session ID
// Matches by tty path (reliable) or falls back to searching session names
async function focusITermTab(sessionId) {
  // First, try to find the tty for this session
  let tty = null;
  try {
    const sessionPath = join(SESSIONS_DIR, `session-${sessionId}.json`);
    const content = await fs.readFile(sessionPath, 'utf-8');
    const data = JSON.parse(content);
    tty = data.tty;
  } catch { /* no session file or no tty */ }

  const scriptPath = join(SESSIONS_DIR, `_focus-${sessionId}.scpt`);
  let script;

  if (tty) {
    // Match by tty — most reliable
    script = `
tell application "iTerm"
  repeat with w in windows
    repeat with t in tabs of w
      repeat with s in sessions of t
        if tty of s is "${tty}" then
          tell w
            select t
          end tell
          activate
          return "found"
        end if
      end repeat
    end repeat
  end repeat
  return "not found"
end tell
`;
  } else {
    // Fallback: search for session env var or name containing session ID
    script = `
tell application "iTerm"
  repeat with w in windows
    repeat with t in tabs of w
      repeat with s in sessions of t
        if name of s contains "${sessionId}" then
          tell w
            select t
          end tell
          activate
          return "found"
        end if
      end repeat
    end repeat
  end repeat
  return "not found"
end tell
`;
  }

  await fs.writeFile(scriptPath, script);
  try {
    const { stdout } = await execAsync(`osascript '${scriptPath}'`);
    if (stdout.trim() === 'not found') {
      console.warn(`Session ${sessionId} tab not found in iTerm2`);
    }
  } finally {
    fs.unlink(scriptPath).catch(() => {});
  }
}

// REST API endpoints

// GET /api/sessions - return all sessions
app.get('/api/sessions', async (req, res) => {
  try {
    const sessions = await getAllSessions();
    res.json(sessions);
  } catch (err) {
    console.error('Error getting sessions:', err);
    res.status(500).json({ error: 'Failed to retrieve sessions' });
  }
});

// POST /api/sessions - create new session and spawn iTerm2 tab
app.post('/api/sessions', async (req, res) => {
  try {
    const { project, prompt } = req.body;

    if (!project || !prompt) {
      return res.status(400).json({ error: 'Missing required fields: project, prompt' });
    }

    const id = crypto.randomBytes(3).toString('hex');
    const projectName = project.split('/').filter(Boolean).pop() || project;

    // Check if repo is already in use by another session — create worktree if so
    let workDir = project;
    let isWorktree = false;
    let worktreePath = null;
    let worktreeBranch = null;

    try {
      const { stdout: repoRoot } = await execAsync(`git -C "${project}" rev-parse --show-toplevel`);
      const root = repoRoot.trim();

      // Check existing active sessions for same repo
      const existingSessions = await getAllSessions();
      const repoInUse = existingSessions.some(s => {
        if (s.status === 'done' || s.status === 'error') return false;
        try {
          // Compare workDir or project with the same repo root
          return s.project && s.project.startsWith(root);
        } catch { return false; }
      });

      if (repoInUse) {
        await fs.mkdir(WORKTREE_DIR, { recursive: true });
        worktreeBranch = `cc/${id}`;
        worktreePath = join(WORKTREE_DIR, `${projectName}-${id}`);
        await execAsync(`git -C "${root}" worktree add -b "${worktreeBranch}" "${worktreePath}" HEAD`);
        workDir = worktreePath;
        isWorktree = true;
        console.log(`Created worktree at ${worktreePath} (branch: ${worktreeBranch})`);
      }
    } catch {
      // Not a git repo or git error — proceed without worktree
    }

    const sessionData = {
      id,
      project,
      projectName,
      prompt,
      workDir,
      isWorktree,
      worktreePath,
      worktreeBranch,
      status: 'in_progress',
      currentTask: 'Starting...',
      progress: 0,
      completed: [],
      remaining: [],
      needsInput: false,
      inputQuestion: null,
      blockers: [],
      startedAt: new Date().toISOString(),
      lastUpdate: new Date().toISOString(),
    };

    // Write session file
    const sessionPath = join(SESSIONS_DIR, `session-${id}.json`);
    await fs.writeFile(sessionPath, JSON.stringify(sessionData, null, 2));

    // Respond immediately so UI updates
    res.json(sessionData);

    // Spawn iTerm2 tab async — don't block the response
    spawnITermTab(id, workDir, prompt).catch(err => {
      console.warn(`iTerm2 spawn warning (session ${id}):`, err.message);
    });
  } catch (err) {
    console.error('Error creating session:', err);
    res.status(500).json({ error: err.message || 'Failed to create session' });
  }
});

// POST /api/sessions/import - import an existing running Claude session
app.post('/api/sessions/import', async (req, res) => {
  try {
    const { project, description } = req.body;

    if (!project) {
      return res.status(400).json({ error: 'Missing required field: project' });
    }

    const id = crypto.randomBytes(3).toString('hex');
    const projectName = project.split('/').filter(Boolean).pop() || project;

    const sessionData = {
      id,
      project,
      projectName,
      prompt: description || 'Imported session',
      workDir: project,
      isWorktree: false,
      worktreePath: null,
      worktreeBranch: null,
      imported: true,
      status: 'in_progress',
      currentTask: 'Imported — status will update when session reports',
      progress: 0,
      completed: [],
      remaining: [],
      needsInput: false,
      inputQuestion: null,
      blockers: [],
      startedAt: new Date().toISOString(),
      lastUpdate: new Date().toISOString(),
    };

    const sessionPath = join(SESSIONS_DIR, `session-${id}.json`);
    await fs.writeFile(sessionPath, JSON.stringify(sessionData, null, 2));

    res.json(sessionData);
  } catch (err) {
    console.error('Error importing session:', err);
    res.status(500).json({ error: err.message || 'Failed to import session' });
  }
});

// POST /api/sessions/detect - detect running claude processes
app.post('/api/sessions/detect', async (req, res) => {
  try {
    // Find running claude processes and their working directories
    const { stdout } = await execAsync(
      `ps aux | grep -E '[c]laude' | grep -v 'node.*cc-control-tower' | awk '{print $2}'`
    );
    const pids = stdout.trim().split('\n').filter(Boolean);

    const detected = [];
    for (const pid of pids) {
      try {
        const { stdout: cwdInfo } = await execAsync(`lsof -p ${pid} 2>/dev/null | grep cwd | awk '{print $NF}'`);
        const cwd = cwdInfo.trim();
        if (cwd) {
          // Check if already tracked
          const existing = await getAllSessions();
          const alreadyTracked = existing.some(s =>
            s.project === cwd || s.workDir === cwd
          );
          if (!alreadyTracked) {
            detected.push({
              pid: parseInt(pid),
              cwd,
              projectName: cwd.split('/').filter(Boolean).pop()
            });
          }
        }
      } catch { /* skip this pid */ }
    }

    res.json(detected);
  } catch (err) {
    res.json([]); // No processes found
  }
});

// POST /api/sessions/:id/focus - focus iTerm2 tab
app.post('/api/sessions/:id/focus', async (req, res) => {
  try {
    const { id } = req.params;
    await focusITermTab(id);
    res.json({ success: true });
  } catch (err) {
    console.error('Error focusing session:', err);
    res.status(500).json({ error: err.message || 'Failed to focus session' });
  }
});

// DELETE /api/sessions/:id - remove session file and clean up worktree
app.delete('/api/sessions/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const sessionPath = join(SESSIONS_DIR, `session-${id}.json`);

    // Read session to check for worktree before deleting
    let session = null;
    try {
      const content = await fs.readFile(sessionPath, 'utf-8');
      session = JSON.parse(content);
    } catch { /* file may not exist */ }

    // Clean up git worktree if one was created
    if (session?.isWorktree && session.worktreePath) {
      try {
        const repoRoot = session.project;
        await execAsync(`git -C "${repoRoot}" worktree remove "${session.worktreePath}" --force`);
        // Also delete the branch
        if (session.worktreeBranch) {
          await execAsync(`git -C "${repoRoot}" branch -D "${session.worktreeBranch}"`);
        }
        console.log(`Cleaned up worktree: ${session.worktreePath}`);
      } catch (err) {
        console.warn(`Worktree cleanup warning: ${err.message}`);
      }
    }

    await fs.unlink(sessionPath);
    res.json({ success: true });
  } catch (err) {
    console.error('Error deleting session:', err);
    res.status(500).json({ error: 'Failed to delete session' });
  }
});

// In production, serve static files from ../dist/
if (process.env.NODE_ENV === 'production') {
  const distPath = join(__dirname, '..', 'dist');
  app.use(express.static(distPath));

  app.get('*', (req, res) => {
    res.sendFile(join(distPath, 'index.html'));
  });
}

// Idle detection: if a session hasn't been updated in 60s and is still in_progress,
// it's probably waiting for user input
const IDLE_CHECK_INTERVAL = 5_000; // check every 5s
const IDLE_THRESHOLD = 30_000; // 30s without update = idle

setInterval(async () => {
  try {
    const sessions = await getAllSessions();
    const now = Date.now();
    for (const session of sessions) {
      if (session.status !== 'in_progress') continue;
      const lastUpdate = new Date(session.lastUpdate).getTime();
      if (now - lastUpdate > IDLE_THRESHOLD) {
        const sessionPath = join(SESSIONS_DIR, `session-${session.id}.json`);
        const updated = {
          ...session,
          status: 'waiting_for_input',
          needsInput: true,
          inputQuestion: session.inputQuestion || 'Session idle — may be waiting for input',
          lastUpdate: new Date().toISOString(),
        };
        await fs.writeFile(sessionPath, JSON.stringify(updated, null, 2));
      }
    }
  } catch { /* ignore errors in idle check */ }
}, IDLE_CHECK_INTERVAL);

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, closing server...');
  watcher.close();  // fs.watch watcher
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});
