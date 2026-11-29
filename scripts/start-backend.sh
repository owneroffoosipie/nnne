#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
mkdir -p logs

if lsof -iTCP:4000 -sTCP:LISTEN -t >/dev/null 2>&1; then
  echo "Backend already listening on http://localhost:4000"
  lsof -iTCP:4000 -sTCP:LISTEN
  exit 0
fi

nohup node --env-file=.env backend/src/index.js >> logs/backend.log 2>&1 &
echo $! > logs/backend.pid
sleep 2

if lsof -iTCP:4000 -sTCP:LISTEN -t >/dev/null 2>&1; then
  echo "Backend started (PID $(cat logs/backend.pid)) → http://localhost:4000"
  echo "Log: logs/backend.log"
else
  echo "Backend failed to bind :4000. Last log lines:"
  tail -20 logs/backend.log || true
  exit 1
fi