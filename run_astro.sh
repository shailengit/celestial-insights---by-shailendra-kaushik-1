#!/usr/bin/env bash
#
# run_astro.sh - start Celestial Insights in a fresh session.
#
# Stops whatever stack is already running and starts a new one: the Express
# API (3001), Vite (5175), the LiveKit dev server (7880) and the Python voice
# agent. By default the stack is detached: the script returns once the app
# ports answer, and everything keeps running until you stop it.
#
#   ./run_astro.sh            restart app + voice in the background
#   ./run_astro.sh --fg       restart; app stays attached (Ctrl-C stops the app)
#   ./run_astro.sh --stop     stop app, LiveKit and the voice agent
#   ./run_astro.sh --status   show what is running
#   ./run_astro.sh --open     restart, then open the app in a browser
#   ./run_astro.sh --no-voice restart the app only
#
# Ports and the LiveKit URL can be overridden with API_PORT, CLIENT_PORT and
# LIVEKIT_PORT.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

API_PORT="${API_PORT:-3001}"
CLIENT_PORT="${CLIENT_PORT:-5175}"
LIVEKIT_PORT="${LIVEKIT_PORT:-7880}"
LOG_DIR="$ROOT_DIR/logs"
LOG_FILE="$LOG_DIR/astro.log"
PID_FILE="$LOG_DIR/astro.pid"
LIVEKIT_LOG="$LOG_DIR/livekit.log"
LIVEKIT_PID_FILE="$LOG_DIR/livekit.pid"
VOICE_LOG="$LOG_DIR/voice-agent.log"
VOICE_PID_FILE="$LOG_DIR/voice-agent.pid"
VOICE_DIR="$ROOT_DIR/voice"
WAIT_SECONDS="${WAIT_SECONDS:-60}"

MODE="background"
OPEN_BROWSER=0
VOICE_ENABLED=1

usage() {
  sed -n '3,17p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

for arg in "$@"; do
  case "$arg" in
    --fg|--foreground) MODE="foreground" ;;
    --stop)            MODE="stop" ;;
    --status)          MODE="status" ;;
    --open)            OPEN_BROWSER=1 ;;
    --no-voice)        VOICE_ENABLED=0 ;;
    -h|--help)         usage; exit 0 ;;
    *) echo "run_astro.sh: unknown option '$arg' (try --help)" >&2; exit 2 ;;
  esac
done

# ---------------------------------------------------------------- helpers ---

port_pids() {
  lsof -nP -ti "tcp:$1" -sTCP:LISTEN 2>/dev/null || true
}

port_up() {
  curl -sS -o /dev/null --max-time 2 "http://127.0.0.1:$1/" 2>/dev/null
}

# Every PID that belongs to this app's stack: whoever holds the ports, plus
# any Vite / server wrapper started from this directory. Deduped, never us.
stack_pids() {
  {
    port_pids "$API_PORT"
    port_pids "$CLIENT_PORT"
    pgrep -f "$ROOT_DIR/node_modules/.bin/vite" 2>/dev/null || true
    pgrep -f "$ROOT_DIR/node_modules/.bin/concurrently" 2>/dev/null || true
    if [ -f "$PID_FILE" ]; then cat "$PID_FILE" 2>/dev/null || true; fi
  } | grep -E '^[0-9]+$' | grep -vx "$$" | sort -u || true
}

livekit_pids() {
  {
    port_pids "$LIVEKIT_PORT"
    pgrep -f "livekit-server --dev" 2>/dev/null || true
    if [ -f "$LIVEKIT_PID_FILE" ]; then cat "$LIVEKIT_PID_FILE" 2>/dev/null || true; fi
  } | grep -E '^[0-9]+$' | grep -vx "$$" | sort -u || true
}

voice_pids() {
  {
    if [ -f "$VOICE_PID_FILE" ]; then cat "$VOICE_PID_FILE" 2>/dev/null || true; fi
    pgrep -f "$VOICE_DIR/.venv/bin/python3 agent.py start" 2>/dev/null || true
  } | grep -E '^[0-9]+$' | grep -vx "$$" | sort -u || true
}

# TERM a group, wait briefly, then KILL whatever remains. The predicate is a
# function name so each group can be re-checked live.
stop_group() {
  local label="$1"
  local list_fn="$2"
  local pids
  pids="$($list_fn | tr '\n' ' ' || true)"
  if [ -z "${pids// /}" ]; then
    echo "  no $label process found"
    return 0
  fi

  echo "  stopping $label pids:$pids"
  # shellcheck disable=SC2086
  kill -TERM $pids 2>/dev/null || true

  local i
  for i in $(seq 1 20); do
    [ -z "$($list_fn)" ] && break
    sleep 0.25
  done

  pids="$($list_fn | tr '\n' ' ' || true)"
  if [ -n "${pids// /}" ]; then
    echo "  $label still alive, sending SIGKILL:$pids"
    # shellcheck disable=SC2086
    kill -KILL $pids 2>/dev/null || true
    sleep 0.5
  fi
}

stop_stack() {
  stop_group "app" stack_pids
  rm -f "$PID_FILE"
  for port in "$API_PORT" "$CLIENT_PORT"; do
    if [ -n "$(port_pids "$port")" ]; then
      echo "  warning: port $port is still held by another process" >&2
    fi
  done
}

stop_voice() {
  stop_group "voice agent" voice_pids
  stop_group "livekit server" livekit_pids
  rm -f "$VOICE_PID_FILE" "$LIVEKIT_PID_FILE"
  if [ -n "$(port_pids "$LIVEKIT_PORT")" ]; then
    echo "  warning: port $LIVEKIT_PORT is still held by another process" >&2
  fi
}

show_status() {
  local pid
  for port in "$API_PORT" "$CLIENT_PORT"; do
    pid="$(port_pids "$port" | head -1 || true)"
    if [ -n "$pid" ]; then
      echo "  :$port   up    (pid $pid)"
    else
      echo "  :$port   down"
    fi
  done

  pid="$(port_pids "$LIVEKIT_PORT" | head -1 || true)"
  if [ -n "$pid" ]; then
    echo "  :$LIVEKIT_PORT  LiveKit up (pid $pid)"
  else
    echo "  :$LIVEKIT_PORT  LiveKit down"
  fi

  pid="$(voice_pids | head -1 || true)"
  if [ -n "$pid" ]; then
    echo "  voice     agent up (pid $pid)"
  else
    echo "  voice     agent down"
  fi

  if [ -f "$LOG_FILE" ]; then echo "  logs      $LOG_DIR"; fi
}

wait_for_stack() {
  local deadline=$((SECONDS + WAIT_SECONDS)) api=0 client=0
  while [ "$SECONDS" -lt "$deadline" ]; do
    port_up "$API_PORT" && api=1
    port_up "$CLIENT_PORT" && client=1
    [ "$api" = 1 ] && [ "$client" = 1 ] && return 0
    if [ -f "$PID_FILE" ]; then
      local pid; pid="$(cat "$PID_FILE" 2>/dev/null || true)"
      if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
        echo "  stack exited during startup" >&2
        return 1
      fi
    fi
    sleep 0.5
  done
  echo "  timed out after ${WAIT_SECONDS}s waiting for the stack" >&2
  return 1
}

wait_for_port() {
  local port="$1" deadline=$((SECONDS + WAIT_SECONDS))
  while [ "$SECONDS" -lt "$deadline" ]; do
    [ -n "$(port_pids "$port")" ] && return 0
    sleep 0.25
  done
  return 1
}

start_voice() {
  if [ "$VOICE_ENABLED" != 1 ]; then
    echo "Skipping voice services (--no-voice)."
    return 0
  fi
  command -v livekit-server >/dev/null 2>&1 || {
    echo "  warning: livekit-server is not installed; voice disabled." >&2
    return 0
  }
  command -v uv >/dev/null 2>&1 || {
    echo "  warning: uv is not installed; voice agent disabled." >&2
    return 0
  }
  if [ ! -d "$VOICE_DIR/.venv" ]; then
    echo "  warning: voice/.venv is missing (run: cd voice && uv sync); voice agent disabled." >&2
    return 0
  fi
  if [ ! -f "$ROOT_DIR/.env.local" ]; then
    echo "  warning: .env.local is missing; voice agent disabled." >&2
    return 0
  fi

  echo "Starting LiveKit dev server..."
  { echo "===== $(date '+%Y-%m-%d %H:%M:%S') ====="; } > "$LIVEKIT_LOG"
  nohup livekit-server --dev >> "$LIVEKIT_LOG" 2>&1 < /dev/null &
  echo "$!" > "$LIVEKIT_PID_FILE"
  if ! wait_for_port "$LIVEKIT_PORT"; then
    echo "  warning: LiveKit did not start on :$LIVEKIT_PORT (see $LIVEKIT_LOG)" >&2
    return 0
  fi

  echo "Starting voice agent..."
  { echo "===== $(date '+%Y-%m-%d %H:%M:%S') ====="; } > "$VOICE_LOG"
  # The agent reads LIVEKIT_* / GOOGLE_API_KEY / VOICE_* from .env.local.
  nohup bash -c 'set -e; set -a; . "$1/.env.local"; set +a; cd "$1/voice"; exec uv run python agent.py start' \
    _ "$ROOT_DIR" >> "$VOICE_LOG" 2>&1 < /dev/null &
  echo "$!" > "$VOICE_PID_FILE"

  local deadline=$((SECONDS + WAIT_SECONDS))
  while [ "$SECONDS" -lt "$deadline" ]; do
    if grep -q "registered worker" "$VOICE_LOG" 2>/dev/null; then
      return 0
    fi
    if [ -f "$VOICE_PID_FILE" ] && ! kill -0 "$(cat "$VOICE_PID_FILE")" 2>/dev/null; then
      break
    fi
    sleep 0.5
  done
  echo "  warning: voice agent did not register (see $VOICE_LOG)" >&2
  return 0
}

# ------------------------------------------------------------------- main ---

case "$MODE" in
  stop)
    echo "Stopping Celestial Insights..."
    stop_stack
    stop_voice
    echo "Stopped."
    exit 0
    ;;
  status)
    echo "Celestial Insights:"
    show_status
    exit 0
    ;;
esac

command -v node >/dev/null 2>&1 || { echo "node is not installed" >&2; exit 1; }
command -v npm  >/dev/null 2>&1 || { echo "npm is not installed"  >&2; exit 1; }

if [ ! -d "$ROOT_DIR/node_modules" ]; then
  echo "Installing dependencies (node_modules missing)..."
  npm install
fi

[ -f "$ROOT_DIR/.env.local" ] || echo "Note: .env.local is missing; Ollama and Stripe features will be unavailable."

mkdir -p "$LOG_DIR"

echo "Stopping any previous stack..."
stop_stack
stop_voice

if [ "$MODE" = "foreground" ]; then
  start_voice
  echo "Starting Celestial Insights in the foreground..."
  echo "  app    http://localhost:$CLIENT_PORT"
  echo "  api    http://localhost:$API_PORT"
  echo "  voice  ws://localhost:$LIVEKIT_PORT"
  echo "  stop   Ctrl-C (app only; run --stop for voice)"
  exec npm run dev
fi

# Fresh log per run, keeping the last four besides this one.
if [ -f "$LOG_FILE" ]; then
  mv -f "$LOG_FILE" "$LOG_FILE.$(date +%Y%m%d-%H%M%S).prev"
fi
OLD_LOGS="$(ls -1t "$LOG_DIR"/astro.log.*.prev 2>/dev/null | tail -n +5 || true)"
if [ -n "$OLD_LOGS" ]; then
  printf '%s\n' "$OLD_LOGS" | while IFS= read -r f; do rm -f "$f"; done
fi

echo "Starting Celestial Insights..."
{
  echo "===== $(date '+%Y-%m-%d %H:%M:%S') ====="
} > "$LOG_FILE"

nohup npm run dev >> "$LOG_FILE" 2>&1 < /dev/null &
STACK_PID=$!
echo "$STACK_PID" > "$PID_FILE"
disown "$STACK_PID" 2>/dev/null || true

if ! wait_for_stack; then
  echo "Startup failed. Last log lines:" >&2
  tail -n 30 "$LOG_FILE" >&2 || true
  stop_stack >/dev/null 2>&1 || true
  exit 1
fi

start_voice

echo
echo "Celestial Insights is running:"
echo "  app    http://localhost:$CLIENT_PORT"
echo "  api    http://localhost:$API_PORT"
if [ "$VOICE_ENABLED" = 1 ] && [ -n "$(port_pids "$LIVEKIT_PORT")" ]; then
  echo "  voice  ws://localhost:$LIVEKIT_PORT (agent $([ -n "$(voice_pids)" ] && echo up || echo down))"
fi
echo "  pid    $STACK_PID"
echo "  logs   $LOG_DIR"
echo
echo "  stop   $0 --stop"

if [ "$OPEN_BROWSER" = 1 ]; then
  if command -v open >/dev/null 2>&1; then
    open "http://localhost:$CLIENT_PORT"
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://localhost:$CLIENT_PORT" >/dev/null 2>&1 &
  fi
fi
