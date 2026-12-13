#!/bin/bash
# usage: run_migrations.sh [dbname]
# Applies the Supabase stubs and every migration present on disk (in order)
# to a disposable local Postgres database. This script DROPS its target database.
# Destructive setup is refused unless NSL_ALLOW_TEST_DB_RESET=1 is explicitly set.
# Windows/Git Bash friendly; expects a running local server.
#   PG_BIN   (default: C:/Program Files/PostgreSQL/18/bin)
#   PG_HOST  (default: 127.0.0.1)
#   PG_PORT  (default: 54329)
#   PG_USER  (default: postgres)
set -e
if [[ "${NSL_ALLOW_TEST_DB_RESET:-}" != "1" ]]; then
  echo "Refusing to drop a database. Set NSL_ALLOW_TEST_DB_RESET=1 only for a disposable local test database." >&2
  exit 2
fi
DB=${1:-nsl_test}
if [[ ! "$DB" =~ ^[a-zA-Z0-9_]+$ ]]; then
  echo "Invalid database name: use only letters, digits, and underscores." >&2
  exit 2
fi
PG_BIN=${PG_BIN:-"C:/Program Files/PostgreSQL/18/bin"}
PG_HOST=${PG_HOST:-127.0.0.1}
PG_PORT=${PG_PORT:-54329}
PG_USER=${PG_USER:-postgres}
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PSQL=("$PG_BIN/psql.exe" -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -v ON_ERROR_STOP=1 -q)

"${PSQL[@]}" -d postgres -c "drop database if exists $DB" -c "create database $DB"
"${PSQL[@]}" -d "$DB" -c "create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;"
"${PSQL[@]}" -d "$DB" -f "$ROOT/supabase/tests/00_stubs.sql"

find "$ROOT/supabase/migrations" -maxdepth 1 -type f -name '*.sql' -print | sort | while IFS= read -r f; do
  echo "== ${f#$ROOT/}"
  "${PSQL[@]}" -d "$DB" -f "$f"
done
echo "All migrations applied to $DB"
