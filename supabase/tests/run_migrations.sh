#!/bin/bash
# usage: run_migrations.sh <dbname>   (local Postgres on /tmp/pgdata, port 54329)
set -e
DB=${1:-nsl_test}
PSQL="runuser -u postgres -- /usr/lib/postgresql/16/bin/psql -h /tmp/pgdata -p 54329 -v ON_ERROR_STOP=1 -q"
$PSQL -d postgres -c "drop database if exists $DB" -c "create database $DB"
$PSQL -d $DB -f /home/claude/nsl-backend/supabase/tests/00_stubs.sql
for f in /home/claude/nsl-backend/supabase/migrations/*.sql; do echo "== $f"; $PSQL -d $DB -f "$f"; done
