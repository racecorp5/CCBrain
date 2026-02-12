#!/bin/bash
# cc-hook.sh — Claude Code hook for CC Control Tower
# Used for both PostToolUse and UserPromptSubmit events
# Matches session by tty (from PPID) or working directory

SESSIONS_DIR="$HOME/.omc/sessions"
[[ ! -d "$SESSIONS_DIR" ]] && exit 0

# Determine which hook event triggered us based on arg
HOOK_EVENT="${CC_HOOK_EVENT:-PostToolUse}"

# Find our session file
find_session() {
  # Try tty match
  local MY_TTY="/dev/$(ps -o tty= -p $PPID 2>/dev/null | tr -d ' ')"
  if [[ "$MY_TTY" != "/dev/" ]]; then
    for f in "$SESSIONS_DIR"/session-*.json; do
      [[ -f "$f" ]] || continue
      local FILE_TTY=$(jq -r '.tty // empty' "$f" 2>/dev/null)
      if [[ -n "$FILE_TTY" && "$FILE_TTY" == "$MY_TTY" ]]; then
        echo "$f"
        return
      fi
    done
  fi

  # Try PWD match
  for f in "$SESSIONS_DIR"/session-*.json; do
    [[ -f "$f" ]] || continue
    local FILE_DIR=$(jq -r '.workDir // .project // empty' "$f" 2>/dev/null)
    if [[ -n "$FILE_DIR" && "$FILE_DIR" == "$PWD" ]]; then
      echo "$f"
      return
    fi
  done
}

SESSION_FILE=$(find_session)
[[ -z "$SESSION_FILE" ]] && exit 0

NOW=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

# Read stdin (hook input JSON)
INPUT=$(cat)
TOOL_NAME=$(echo "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)

if [[ "$HOOK_EVENT" == "UserPromptSubmit" ]]; then
  # User sent a message — Claude will start working
  jq --arg now "$NOW" \
    '.status = "in_progress" | .needsInput = false | .inputQuestion = null | .lastUpdate = $now' \
    "$SESSION_FILE" > "/tmp/cc-hook-$$.json" 2>/dev/null && \
    mv "/tmp/cc-hook-$$.json" "$SESSION_FILE" 2>/dev/null

elif [[ "$TOOL_NAME" == "AskUserQuestion" ]]; then
  # Claude is asking the user something
  QUESTION=$(echo "$INPUT" | jq -r '.tool_input.question // .tool_input.questions[0].question // "Waiting for input"' 2>/dev/null)
  jq --arg now "$NOW" --arg q "${QUESTION:-Waiting for input}" \
    '.status = "waiting_for_input" | .needsInput = true | .inputQuestion = $q | .lastUpdate = $now' \
    "$SESSION_FILE" > "/tmp/cc-hook-$$.json" 2>/dev/null && \
    mv "/tmp/cc-hook-$$.json" "$SESSION_FILE" 2>/dev/null

else
  # Regular tool use — update activity and clear any waiting state
  jq --arg now "$NOW" --arg tool "${TOOL_NAME:-unknown}" \
    '.status = "in_progress" | .needsInput = false | .inputQuestion = null | .lastUpdate = $now |
     if .currentTask == "Starting..." or .currentTask == null then
       .currentTask = "Working (" + $tool + ")"
     else . end' \
    "$SESSION_FILE" > "/tmp/cc-hook-$$.json" 2>/dev/null && \
    mv "/tmp/cc-hook-$$.json" "$SESSION_FILE" 2>/dev/null
fi

exit 0
