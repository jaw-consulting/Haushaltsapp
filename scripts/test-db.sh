#!/usr/bin/env bash
# Führt die Datenbanktests gegen eine frische lokale Postgres-Datenbank aus.
# Verbindung über PG*-Umgebungsvariablen (PGHOST, PGPORT, PGUSER). Braucht keinen Supabase-Stack.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=haushalt_test
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
run() { psql -q -X -t -A -v ON_ERROR_STOP=1 -d "$DB" -f "$1"; }
run supabase/tests/_supabase_stub.sql
for f in supabase/migrations/*.sql; do run "$f"; done
for f in supabase/tests/*.test.sql; do echo "== $f"; run "$f"; done
