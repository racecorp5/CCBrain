#!/bin/bash
# cc-cleanup - Remove old or completed Claude Code sessions

set -euo pipefail

show_help() {
  cat <<EOF
cc-cleanup - Remove old or completed Claude Code sessions

USAGE:
  cc-cleanup [OPTIONS]

DESCRIPTION:
  Removes session files that are:
  - Older than 24 hours (default)
  - Have status "done"

OPTIONS:
  --help, -h       Show this help message
  --max-age HOURS  Remove sessions older than HOURS (default: 24)
  --dry-run        Show what would be removed without deleting
  --all            Remove all sessions regardless of age/status
  --force          Skip confirmation prompt

EXAMPLES:
  cc-cleanup
  cc-cleanup --max-age 48
  cc-cleanup --dry-run
  cc-cleanup --all --force

ENVIRONMENT:
  SESSION_DIR  Override session directory (default: ~/.omc/sessions)
EOF
  exit 0
}

# Defaults
SESSION_DIR="${SESSION_DIR:-$HOME/.omc/sessions}"
MAX_AGE_HOURS=24
DRY_RUN=false
REMOVE_ALL=false
FORCE=false

# Parse arguments
while [[ $# -gt 0 ]]; do
  case "$1" in
    --help|-h)
      show_help
      ;;
    --max-age)
      MAX_AGE_HOURS="$2"
      shift 2
      ;;
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --all)
      REMOVE_ALL=true
      shift
      ;;
    --force)
      FORCE=true
      shift
      ;;
    *)
      echo "Unknown option: $1"
      echo "Run 'cc-cleanup --help' for usage"
      exit 1
      ;;
  esac
done

# Check if session directory exists
if [[ ! -d "$SESSION_DIR" ]]; then
  echo "No session directory found at $SESSION_DIR"
  exit 0
fi

# Find session files
SESSION_FILES=("$SESSION_DIR"/session-*.json)

# Check if any sessions exist
if [[ ! -e "${SESSION_FILES[0]}" ]]; then
  echo "No sessions found in $SESSION_DIR"
  exit 0
fi

# Current timestamp in seconds
NOW=$(date +%s)
MAX_AGE_SECONDS=$((MAX_AGE_HOURS * 3600))

# Arrays to track removals
TO_REMOVE=()
REASONS=()

# Check each session
for session_file in "${SESSION_FILES[@]}"; do
  if [[ ! -f "$session_file" ]]; then
    continue
  fi

  should_remove=false
  reason=""

  if [[ "$REMOVE_ALL" == "true" ]]; then
    should_remove=true
    reason="--all flag"
  else
    # Check age
    file_mtime=$(stat -f %m "$session_file" 2>/dev/null || stat -c %Y "$session_file" 2>/dev/null || echo "0")
    age_seconds=$((NOW - file_mtime))

    if [[ $age_seconds -gt $MAX_AGE_SECONDS ]]; then
      should_remove=true
      hours=$((age_seconds / 3600))
      reason="older than $hours hours"
    fi

    # Check status
    if command -v jq >/dev/null 2>&1; then
      status=$(jq -r '.status // "unknown"' "$session_file" 2>/dev/null || echo "unknown")
      if [[ "$status" == "done" ]]; then
        should_remove=true
        reason="${reason:+$reason, }status is 'done'"
      fi
    fi
  fi

  if [[ "$should_remove" == "true" ]]; then
    TO_REMOVE+=("$session_file")
    REASONS+=("$reason")
  fi
done

# Nothing to remove
if [[ ${#TO_REMOVE[@]} -eq 0 ]]; then
  echo "No sessions to remove"
  exit 0
fi

# Show what will be removed
echo "Found ${#TO_REMOVE[@]} session(s) to remove:"
echo ""
for i in "${!TO_REMOVE[@]}"; do
  session_file="${TO_REMOVE[$i]}"
  reason="${REASONS[$i]}"
  session_id=$(basename "$session_file" | sed 's/session-\(.*\)\.json/\1/')
  echo "  $session_id - $reason"
done
echo ""

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[DRY RUN] No files were removed"
  exit 0
fi

# Confirm unless force flag
if [[ "$FORCE" != "true" ]]; then
  read -p "Remove these sessions? [y/N] " -n 1 -r
  echo
  if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "Cancelled"
    exit 0
  fi
fi

# Remove sessions
removed=0
for session_file in "${TO_REMOVE[@]}"; do
  if rm "$session_file" 2>/dev/null; then
    ((removed++)) || true
  else
    echo "Warning: Failed to remove $session_file"
  fi
done

echo "Removed $removed session(s)"
