#!/usr/bin/env bash
# Empty users + trade history on the same DB the app uses.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
"$ROOT/scripts/mysql-cli.sh" < "$ROOT/backend/scripts/empty-users-and-trades.sql"
