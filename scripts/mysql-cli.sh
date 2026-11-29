#!/usr/bin/env bash
# MySQL CLI using the same host/port/database as the app (.env).
# Usage: npm run db:cli -- -e "SELECT COUNT(*) FROM users"

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/.env"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing $ENV_FILE — copy .env.example to .env first." >&2
  exit 1
fi

# shellcheck disable=SC1090
set -a
source "$ENV_FILE"
set +a

HOST="${MYSQL_HOST:-127.0.0.1}"
PORT="${MYSQL_PORT:-3306}"
USER="${MYSQL_USER:-root}"
PASS="${MYSQL_PASSWORD:-}"
DB="${MYSQL_DATABASE:-auratrade1}"

if [[ "$PORT" == "3307" && -x "/Applications/XAMPP/xamppfiles/bin/mysql" ]]; then
  MYSQL_BIN="/Applications/XAMPP/xamppfiles/bin/mysql"
else
  MYSQL_BIN="mysql"
fi

ARGS=(-h "$HOST" -P "$PORT" -u "$USER")
if [[ -n "$PASS" ]]; then
  ARGS+=(-p"$PASS")
fi
ARGS+=("$DB")

exec "$MYSQL_BIN" "${ARGS[@]}" "$@"
