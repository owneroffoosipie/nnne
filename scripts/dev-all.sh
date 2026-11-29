#!/usr/bin/env bash
# Frontend + API for local dev (two processes; Ctrl+C stops both).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

bash scripts/start-backend.sh

cleanup() {
  echo ""
  echo "Shutting down…"
  bash scripts/stop-backend.sh
}
trap cleanup EXIT INT TERM

npm run sync-env
cd frontend && exec npm run dev