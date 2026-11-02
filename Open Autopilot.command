#!/bin/bash
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "$0")" && pwd)"
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/local/go/bin:$PATH"
WEB_PORT="${AUTOPILOT_WEB_PORT:-3000}"
API_PORT="${AUTOPILOT_API_PORT:-8080}"
URL="http://127.0.0.1:$WEB_PORT"
export NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-http://127.0.0.1:$API_PORT}"
API_PID=""
API_TMP=""
OPENER_PID=""

cleanup() {
  if [ -n "$OPENER_PID" ]; then kill "$OPENER_PID" 2>/dev/null || true; fi
  if [ -n "$API_PID" ]; then kill "$API_PID" 2>/dev/null || true; fi
  if [ -n "$API_TMP" ]; then rm -f "$API_TMP/autopilot-api"; rmdir "$API_TMP" 2>/dev/null || true; fi
}
trap cleanup EXIT

open_browser() {
  if command -v open >/dev/null 2>&1; then open "$URL";
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL";
  else printf '\nOpen %s in your browser.\n' "$URL"; fi
}

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  printf 'Install Node.js 24 from https://nodejs.org, then open this file again.\n'
  exit 1
fi

# Load existing API settings; local overrides take precedence.
if [ -f "$ROOT/api/.env" ]; then
  set -a
  . "$ROOT/api/.env"
  set +a
fi
if [ -f "$ROOT/api/.env.local" ]; then
  set -a
  . "$ROOT/api/.env.local"
  set +a
fi

GO_BINARY="${GO_BINARY:-go}"
if ! curl --silent --fail --max-time 2 "http://127.0.0.1:$API_PORT/health" >/dev/null 2>&1; then
  if command -v "$GO_BINARY" >/dev/null 2>&1; then
    printf 'Starting the account and plan service on port %s…\n' "$API_PORT"
    API_TMP="$(mktemp -d "${TMPDIR:-/tmp}/autopilot.XXXXXX")"
    (cd "$ROOT/api" && "$GO_BINARY" build -o "$API_TMP/autopilot-api" .)
    (
      cd "$ROOT/api"
      exec env API_ADDR="127.0.0.1:$API_PORT" WEB_ORIGIN="$URL,http://localhost:$WEB_PORT" "$API_TMP/autopilot-api"
    ) &
    API_PID=$!
  else
    printf 'Curated planning is ready without Go. Install Go 1.24+ to use account sync and the API.\n'
  fi
fi

if curl --silent --fail --max-time 2 "$URL" | grep '<title>Autopilot' >/dev/null; then
  open_browser
  if [ -n "$API_PID" ]; then
    printf '\nAutopilot is open. Leave this window open; press Control-C to stop the service.\n'
    wait "$API_PID"
  fi
  exit 0
fi

cd "$ROOT/web"
if [ ! -d node_modules ]; then
  printf 'Installing the website dependencies (first run only)…\n'
  npm ci
fi

printf '\nStarting Autopilot at %s\nLeave this window open. Press Control-C to stop.\n\n' "$URL"
(
  for attempt in {1..120}; do
    if curl --silent --fail --max-time 2 "$URL" | grep '<title>Autopilot' >/dev/null; then
      open_browser
      exit 0
    fi
    sleep 1
  done
  printf '\nThe website is taking longer to start. Check the messages above, then open %s.\n' "$URL"
) &
OPENER_PID=$!
npm run dev -- --hostname 127.0.0.1 --port "$WEB_PORT"
