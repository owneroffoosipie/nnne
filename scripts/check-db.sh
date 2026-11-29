#!/usr/bin/env bash
# Verify MySQL connection using the same .env port as the app.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
source "$ROOT/.env" 2>/dev/null || true

echo "Checking MySQL → ${MYSQL_HOST:-127.0.0.1}:${MYSQL_PORT:-3306}/${MYSQL_DATABASE:-auratrade1}"

"$ROOT/scripts/mysql-cli.sh" -e "
SELECT 'users' AS tbl, COUNT(*) AS cnt FROM users
UNION ALL SELECT 'transaction_log', COUNT(*) FROM transaction_log;
" && echo "OK — app and phpMyAdmin should both use this database."
