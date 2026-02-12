# CC Control Tower - Session Status Reporting

Add this section to your `~/.claude/CLAUDE.md` to enable automatic session status reporting for Claude Code sessions launched via the `cw` command.

## Installation Instructions

1. Open your Claude configuration file:
   ```bash
   code ~/.claude/CLAUDE.md
   ```

2. Add the section below to your CLAUDE.md file

3. Save and close

## Configuration to Add

```markdown
## Session Status Reporting (CC Control Tower)

When working in a Claude Code session, automatically detect and update session status files for the CC Control Tower dashboard.

### Session Detection

At the START of each session, check if a session file exists:

```bash
# Look for session files matching your current working directory
find ~/.omc/sessions -name "session-*.json" -type f -exec grep -l "$(pwd)" {} \;
```

If a match is found, store the session ID and file path for status updates throughout the session.

### When to Update

Update your session file at these key moments:

- **Session start** - Set status to "in_progress"
- **Task completion** - Add to completed array, update progress
- **New task start** - Update currentTask field
- **User input needed** - Set needsInput=true, add inputQuestion
- **Blocker encountered** - Set status to "blocked", add to blockers array
- **Error state** - Set status to "error", add to blockers
- **Work complete** - Set status to "done", progress=100

### Fields to Update

Update these fields in `~/.omc/sessions/session-{id}.json`:

| Field | Type | Values/Description |
|-------|------|-------------------|
| `status` | string | "starting", "in_progress", "blocked", "waiting_for_input", "done", "error" |
| `currentTask` | string | Brief description of current work (e.g., "Implementing OAuth callback") |
| `progress` | number | Estimated 0-100 based on completed/remaining ratio |
| `completed` | array | List of completed task descriptions |
| `remaining` | array | List of remaining task descriptions |
| `needsInput` | boolean | true if waiting for user input to continue |
| `inputQuestion` | string | The specific question needing an answer (if needsInput=true) |
| `blockers` | array | List of blocker descriptions (if status="blocked") |
| `lastUpdate` | string | Current ISO timestamp |

### Update Method

Use jq to safely update the JSON file:

```bash
# Example: Update status and current task
SESSION_ID="abc123"  # Replace with detected session ID
NOW=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

cat ~/.omc/sessions/session-${SESSION_ID}.json | \
  jq --arg now "$NOW" \
     '.status = "in_progress" |
      .currentTask = "Implementing user authentication" |
      .progress = 45 |
      .lastUpdate = $now' > /tmp/session-update.json && \
  mv /tmp/session-update.json ~/.omc/sessions/session-${SESSION_ID}.json
```

### Update Examples

**Starting a new task:**
```bash
jq --arg now "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" \
   '.status = "in_progress" |
    .currentTask = "Refactoring database layer" |
    .remaining += ["Add migration scripts"] |
    .lastUpdate = $now' ~/.omc/sessions/session-${SESSION_ID}.json > /tmp/s.json && \
   mv /tmp/s.json ~/.omc/sessions/session-${SESSION_ID}.json
```

**Completing a task:**
```bash
jq --arg now "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" \
   '.completed += ["Implemented OAuth callback"] |
    .remaining = (.remaining - ["Implement OAuth callback"]) |
    .progress = (((.completed | length) / ((.completed | length) + (.remaining | length))) * 100 | floor) |
    .lastUpdate = $now' ~/.omc/sessions/session-${SESSION_ID}.json > /tmp/s.json && \
   mv /tmp/s.json ~/.omc/sessions/session-${SESSION_ID}.json
```

**Requesting user input:**
```bash
jq --arg now "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" \
   '.status = "waiting_for_input" |
    .needsInput = true |
    .inputQuestion = "Which database should I use? (postgres/mysql/sqlite)" |
    .lastUpdate = $now' ~/.omc/sessions/session-${SESSION_ID}.json > /tmp/s.json && \
   mv /tmp/s.json ~/.omc/sessions/session-${SESSION_ID}.json
```

**Encountering a blocker:**
```bash
jq --arg now "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" \
   '.status = "blocked" |
    .blockers += ["Missing environment variable DATABASE_URL"] |
    .lastUpdate = $now' ~/.omc/sessions/session-${SESSION_ID}.json > /tmp/s.json && \
   mv /tmp/s.json ~/.omc/sessions/session-${SESSION_ID}.json
```

**Completing all work:**
```bash
jq --arg now "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" \
   '.status = "done" |
    .progress = 100 |
    .currentTask = "All tasks completed" |
    .remaining = [] |
    .lastUpdate = $now' ~/.omc/sessions/session-${SESSION_ID}.json > /tmp/s.json && \
   mv /tmp/s.json ~/.omc/sessions/session-${SESSION_ID}.json
```

### Best Practices

1. **Be concise** - Keep task descriptions under 50 characters
2. **Update frequently** - Don't let updates lag more than 5 minutes
3. **Be specific** - "Implementing auth callback" not "Working on code"
4. **Calculate progress accurately** - Base on completed/remaining ratio
5. **Set needsInput immediately** - Don't wait for user to check dashboard
6. **Clear blockers** - When resolved, remove from blockers array and update status

### Troubleshooting

If session updates aren't working:

1. Verify session file exists: `ls -la ~/.omc/sessions/`
2. Check JSON is valid: `jq . ~/.omc/sessions/session-{id}.json`
3. Ensure jq is installed: `which jq`
4. Check write permissions: `ls -la ~/.omc/sessions/`

The CC Control Tower dashboard (`cc-status`) reads these files in real-time to display session progress.
```

## After Adding to CLAUDE.md

1. Restart any active Claude Code sessions for changes to take effect
2. Launch a new session with `cw "test prompt"` to verify reporting works
3. Run `cc-status` to see the session appear in the dashboard

## Notes

- Session files are automatically cleaned up after 24 hours or when status is "done" (via `cc-cleanup`)
- The dashboard supports watching mode: `cc-status --watch 5` for auto-refresh
- Session updates are read-only for the dashboard - Claude updates them, you view them
- Make the scripts executable after installation:
  ```bash
  chmod +x ~/cc-control-tower/scripts/*.sh
  ```
