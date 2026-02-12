#!/bin/bash
# cc-status - Quick dashboard for Claude Code sessions

set -euo pipefail

show_help() {
  cat <<EOF
cc-status - Quick dashboard for Claude Code sessions

USAGE:
  cc-status [OPTIONS]

DESCRIPTION:
  Displays a formatted table of all active Claude Code sessions
  with their current status, progress, and time since last update.

OPTIONS:
  --help, -h       Show this help message
  --json           Output raw JSON instead of formatted table
  --watch N        Auto-refresh every N seconds
  --all            Show all sessions (including done/old)

EXAMPLES:
  cc-status
  cc-status --json
  cc-status --watch 5
  cc-status --all

ENVIRONMENT:
  SESSION_DIR  Override session directory (default: ~/.omc/sessions)

OUTPUT:
  ▶ = in progress
  ⏳ = waiting for input
  ⛔ = blocked
  ✓ = done
  ✗ = error
EOF
  exit 0
}

# Defaults
SESSION_DIR="${SESSION_DIR:-$HOME/.omc/sessions}"
JSON_OUTPUT=false
WATCH_SECONDS=0
SHOW_ALL=false

# Parse arguments
while [[ $# -gt 0 ]]; do
  case "$1" in
    --help|-h)
      show_help
      ;;
    --json)
      JSON_OUTPUT=true
      shift
      ;;
    --watch)
      WATCH_SECONDS="$2"
      shift 2
      ;;
    --all)
      SHOW_ALL=true
      shift
      ;;
    *)
      echo "Unknown option: $1"
      echo "Run 'cc-status --help' for usage"
      exit 1
      ;;
  esac
done

# Check for jq
if ! command -v jq >/dev/null 2>&1; then
  echo "Error: jq is required but not installed"
  echo "Install with: brew install jq"
  exit 1
fi

# Function to get time ago string
time_ago() {
  local timestamp="$1"
  local now=$(date +%s)

  # Try to parse ISO timestamp
  local then
  if [[ "$(uname)" == "Darwin" ]]; then
    then=$(date -j -f "%Y-%m-%dT%H:%M:%SZ" "$timestamp" +%s 2>/dev/null || echo "0")
  else
    then=$(date -d "$timestamp" +%s 2>/dev/null || echo "0")
  fi

  if [[ "$then" == "0" ]]; then
    echo "unknown"
    return
  fi

  local diff=$((now - then))

  if [[ $diff -lt 60 ]]; then
    echo "${diff}s ago"
  elif [[ $diff -lt 3600 ]]; then
    echo "$((diff / 60))m ago"
  elif [[ $diff -lt 86400 ]]; then
    echo "$((diff / 3600))h ago"
  else
    echo "$((diff / 86400))d ago"
  fi
}

# Function to get status icon
status_icon() {
  case "$1" in
    in_progress|starting) echo "▶" ;;
    waiting_for_input) echo "⏳" ;;
    blocked) echo "⛔" ;;
    done) echo "✓" ;;
    error) echo "✗" ;;
    *) echo "•" ;;
  esac
}

# Function to render dashboard
render_dashboard() {
  local session_files=("$SESSION_DIR"/session-*.json)

  # Check if any sessions exist
  if [[ ! -e "${session_files[0]}" ]]; then
    echo "No active sessions"
    return
  fi

  # Header
  local current_time=$(date "+%H:%M")
  echo "CC SESSIONS — $current_time"

  # Process each session
  local has_sessions=false
  for session_file in "${session_files[@]}"; do
    if [[ ! -f "$session_file" ]]; then
      continue
    fi

    # Read session data
    local session_data=$(cat "$session_file")
    local status=$(echo "$session_data" | jq -r '.status // "unknown"')

    # Skip done/old sessions unless --all
    if [[ "$SHOW_ALL" != "true" ]] && [[ "$status" == "done" ]]; then
      continue
    fi

    has_sessions=true

    local id=$(echo "$session_data" | jq -r '.id')
    local project_name=$(echo "$session_data" | jq -r '.projectName')
    local current_task=$(echo "$session_data" | jq -r '.currentTask // "No task"')
    local progress=$(echo "$session_data" | jq -r '.progress // 0')
    local last_update=$(echo "$session_data" | jq -r '.lastUpdate')
    local needs_input=$(echo "$session_data" | jq -r '.needsInput // false')
    local input_question=$(echo "$session_data" | jq -r '.inputQuestion // ""')

    # Get icon and time
    local icon=$(status_icon "$status")
    local ago=$(time_ago "$last_update")

    # Format task (add input question if needed)
    local task_display="$current_task"
    if [[ "$needs_input" == "true" ]] && [[ -n "$input_question" ]]; then
      task_display="NEEDS INPUT: $input_question"
    fi

    # Truncate task if too long
    if [[ ${#task_display} -gt 40 ]]; then
      task_display="${task_display:0:37}..."
    fi

    # Pad fields for alignment
    printf "%s %-6s  %-18s  %-43s  %3s%%  (%s)\n" \
      "$icon" "$id" "$project_name" "$task_display" "$progress" "$ago"
  done

  if [[ "$has_sessions" == "false" ]]; then
    echo "No active sessions"
  fi
}

# Function to output JSON
output_json() {
  local session_files=("$SESSION_DIR"/session-*.json)

  if [[ ! -e "${session_files[0]}" ]]; then
    echo "[]"
    return
  fi

  local first=true
  echo "["
  for session_file in "${session_files[@]}"; do
    if [[ ! -f "$session_file" ]]; then
      continue
    fi

    local status=$(jq -r '.status // "unknown"' "$session_file")
    if [[ "$SHOW_ALL" != "true" ]] && [[ "$status" == "done" ]]; then
      continue
    fi

    if [[ "$first" == "true" ]]; then
      first=false
    else
      echo ","
    fi

    cat "$session_file"
  done
  echo ""
  echo "]"
}

# Main execution
main() {
  if [[ ! -d "$SESSION_DIR" ]]; then
    echo "No session directory found at $SESSION_DIR"
    exit 0
  fi

  if [[ "$JSON_OUTPUT" == "true" ]]; then
    output_json
  elif [[ "$WATCH_SECONDS" -gt 0 ]]; then
    while true; do
      clear
      render_dashboard
      sleep "$WATCH_SECONDS"
    done
  else
    render_dashboard
  fi
}

main
