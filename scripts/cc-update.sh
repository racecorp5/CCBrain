#!/bin/bash
# cc-update — Update a CC Control Tower session file
# Usage: cc-update <session-id> <status> <task> <progress>
# Example: cc-update abc123 in_progress "Building auth flow" 50

set -euo pipefail

SESSION_ID="${1:-$CC_SESSION_ID}"
STATUS="${2:-in_progress}"
TASK="${3:-Working...}"
PROGRESS="${4:-0}"

SESSION_FILE="$HOME/.omc/sessions/session-${SESSION_ID}.json"

if [[ ! -f "$SESSION_FILE" ]]; then
  echo "Session file not found: $SESSION_FILE" >&2
  exit 1
fi

NOW=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

jq \
  --arg status "$STATUS" \
  --arg task "$TASK" \
  --argjson progress "$PROGRESS" \
  --arg now "$NOW" \
  '.status = $status | .currentTask = $task | .progress = $progress | .lastUpdate = $now' \
  "$SESSION_FILE" > "/tmp/cc-s-${SESSION_ID}.json" && mv "/tmp/cc-s-${SESSION_ID}.json" "$SESSION_FILE"

echo "Updated session $SESSION_ID: $STATUS — $TASK ($PROGRESS%)"
