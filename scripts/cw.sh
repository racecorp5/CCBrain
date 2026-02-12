#!/bin/bash
# cw - Claude Workflow launcher
# Spawns a new Claude Code session in iTerm2 and registers it
# Automatically uses git worktrees when multiple sessions target the same repo

set -euo pipefail

show_help() {
  cat <<EOF
cw - Claude Workflow launcher

USAGE:
  cw "prompt text" [/path/to/project]

DESCRIPTION:
  Spawns a new Claude Code session in iTerm2 and registers it
  in the CC Control Tower session registry.

  If another active session is already using the same git repo,
  a git worktree is automatically created so sessions don't
  clobber each other's work.

ARGUMENTS:
  prompt       The initial prompt for Claude Code (required)
  project      Path to project directory (default: current directory)

OPTIONS:
  --no-worktree  Skip automatic worktree creation even if repo is in use
  --help, -h     Show this help message

EXAMPLES:
  cw "build auth flow"
  cw "implement OAuth callback" /Users/me/my-project
  cw "fix all TypeScript errors" ~/code/app

ENVIRONMENT:
  SESSION_DIR    Override session directory (default: ~/.omc/sessions)
  WORKTREE_DIR   Override worktree directory (default: ~/.cc-worktrees)

NOTES:
  - Session ID is randomly generated (6 hex characters)
  - Session file created at ~/.omc/sessions/session-{id}.json
  - iTerm2 tab named "cc:{id}" for easy identification
  - Worktrees are created at ~/.cc-worktrees/{project}-{id}
  - Branch name for worktrees: cc/{id}
EOF
  exit 0
}

# Show help if requested
if [[ "${1:-}" == "--help" ]] || [[ "${1:-}" == "-h" ]]; then
  show_help
fi

# Parse flags
NO_WORKTREE=false
POSITIONAL_ARGS=()
for arg in "$@"; do
  case "$arg" in
    --no-worktree) NO_WORKTREE=true ;;
    *) POSITIONAL_ARGS+=("$arg") ;;
  esac
done

# Require at least prompt argument
if [[ ${#POSITIONAL_ARGS[@]} -lt 1 ]]; then
  echo "Error: Prompt required"
  echo "Usage: cw \"prompt text\" [/path/to/project]"
  echo "Run 'cw --help' for more information"
  exit 1
fi

# Parse arguments
PROMPT="${POSITIONAL_ARGS[0]}"
PROJECT_PATH="${POSITIONAL_ARGS[1]:-/Users/justinpruskowski/Documents/projects/brain}"

# Resolve absolute path
PROJECT_PATH="$(cd "$PROJECT_PATH" && pwd)"
PROJECT_NAME="$(basename "$PROJECT_PATH")"

# Generate session ID
SESSION_ID="$(openssl rand -hex 3)"

# Directories
SESSION_DIR="${SESSION_DIR:-$HOME/.omc/sessions}"
WORKTREE_DIR="${WORKTREE_DIR:-$HOME/.cc-worktrees}"
mkdir -p "$SESSION_DIR"

# --- Git Worktree Logic ---
WORK_DIR="$PROJECT_PATH"
IS_WORKTREE=false
WORKTREE_PATH=""
WORKTREE_BRANCH=""

is_git_repo() {
  git -C "$1" rev-parse --is-inside-work-tree &>/dev/null
}

get_repo_root() {
  git -C "$1" rev-parse --show-toplevel 2>/dev/null
}

if [[ "$NO_WORKTREE" == false ]] && is_git_repo "$PROJECT_PATH"; then
  REPO_ROOT="$(get_repo_root "$PROJECT_PATH")"

  # Check if another active session is using this same repo
  REPO_IN_USE=false
  if [[ -d "$SESSION_DIR" ]]; then
    for session_file in "$SESSION_DIR"/session-*.json; do
      [[ -f "$session_file" ]] || continue

      # Skip sessions that are done or errored
      session_status="$(jq -r '.status // "unknown"' "$session_file" 2>/dev/null || echo "unknown")"
      if [[ "$session_status" == "done" ]] || [[ "$session_status" == "error" ]]; then
        continue
      fi

      session_project="$(jq -r '.project // ""' "$session_file" 2>/dev/null || echo "")"
      if [[ -z "$session_project" ]]; then
        continue
      fi

      # Get the repo root for this session's project
      if is_git_repo "$session_project"; then
        session_repo_root="$(get_repo_root "$session_project")"
        if [[ "$session_repo_root" == "$REPO_ROOT" ]]; then
          REPO_IN_USE=true
          break
        fi
      fi
    done
  fi

  if [[ "$REPO_IN_USE" == true ]]; then
    echo "Another session is active in this repo. Creating git worktree..."

    mkdir -p "$WORKTREE_DIR"
    WORKTREE_BRANCH="cc/$SESSION_ID"
    WORKTREE_PATH="$WORKTREE_DIR/${PROJECT_NAME}-${SESSION_ID}"

    # Create a new branch from current HEAD and set up worktree
    git -C "$REPO_ROOT" worktree add -b "$WORKTREE_BRANCH" "$WORKTREE_PATH" HEAD

    WORK_DIR="$WORKTREE_PATH"
    IS_WORKTREE=true
    echo "Worktree created at: $WORKTREE_PATH"
    echo "Branch: $WORKTREE_BRANCH"
  fi
fi

# --- Create Session File ---
NOW="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
SESSION_FILE="$SESSION_DIR/session-$SESSION_ID.json"

# Build JSON with jq for proper escaping
jq -n \
  --arg id "$SESSION_ID" \
  --arg project "$PROJECT_PATH" \
  --arg projectName "$PROJECT_NAME" \
  --arg prompt "$PROMPT" \
  --arg workDir "$WORK_DIR" \
  --argjson isWorktree "$IS_WORKTREE" \
  --arg worktreePath "$WORKTREE_PATH" \
  --arg worktreeBranch "$WORKTREE_BRANCH" \
  --arg now "$NOW" \
  '{
    id: $id,
    project: $project,
    projectName: $projectName,
    prompt: $prompt,
    workDir: $workDir,
    isWorktree: $isWorktree,
    worktreePath: (if $isWorktree then $worktreePath else null end),
    worktreeBranch: (if $isWorktree then $worktreeBranch else null end),
    status: "starting",
    currentTask: "Initializing session",
    progress: 0,
    completed: [],
    remaining: [],
    needsInput: false,
    inputQuestion: null,
    blockers: [],
    startedAt: $now,
    lastUpdate: $now
  }' > "$SESSION_FILE"

# --- Create Launcher Script ---
LAUNCHER="$SESSION_DIR/_launch-$SESSION_ID.sh"

SYS_PROMPT="You are tracked by CC Control Tower (session: $SESSION_ID).
Session file: $SESSION_FILE

MANDATORY: After EVERY significant action (starting work, completing a task, encountering a blocker, needing input, finishing), update your session file using Bash:

jq \\\\
  --arg now \"\\\$(date -u +%Y-%m-%dT%H:%M:%SZ)\" \\\\
  --arg task \"brief description of current task\" \\\\
  --argjson progress 50 \\\\
  '.status = \"in_progress\" | .currentTask = \\\$task | .progress = \\\$progress | .lastUpdate = \\\$now' \\\\
  $SESSION_FILE > /tmp/cc-s-$SESSION_ID.json && mv /tmp/cc-s-$SESSION_ID.json $SESSION_FILE

For completed/remaining arrays, add to .completed and remove from .remaining.
When you need user input: set .needsInput=true, .inputQuestion=\"your question\", .status=\"waiting_for_input\"
When done: set .status=\"done\", .progress=100
When blocked: set .status=\"blocked\", add to .blockers array

Update IMMEDIATELY when starting your first action. Do not wait until the end."

cat > "$LAUNCHER" <<LAUNCHER_EOF
#!/bin/bash
export CC_SESSION_ID="$SESSION_ID"
cd "$WORK_DIR"
exec claude --append-system-prompt "$SYS_PROMPT" "$PROMPT"
LAUNCHER_EOF
chmod +x "$LAUNCHER"

# --- Spawn iTerm2 Tab ---
TTY=$(osascript <<EOF
tell application "iTerm"
  tell current window
    create tab with default profile
    tell current session of current tab
      write text "'$LAUNCHER'"
      return tty
    end tell
  end tell
end tell
EOF
)

# Save tty to session file for focus matching
if [[ -n "$TTY" ]]; then
  jq --arg tty "$TTY" '.tty = $tty' "$SESSION_FILE" > /tmp/cc-session-update.json && \
    mv /tmp/cc-session-update.json "$SESSION_FILE"
fi

# Print session info
echo "Session: $SESSION_ID"
echo "TTY: $TTY"
if [[ "$IS_WORKTREE" == true ]]; then
  echo "Working in worktree: $WORKTREE_PATH (branch: $WORKTREE_BRANCH)"
else
  echo "Working in: $WORK_DIR"
fi
