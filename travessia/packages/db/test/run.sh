#!/bin/sh
# Sobe um Postgres temporário (ou usa $DATABASE_URL), aplica migrations + seed e roda os testes de RLS.
# Requer os binários do PostgreSQL 15+ (initdb, pg_ctl, psql) no PATH ou em $PG_BIN.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PG_BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || echo /usr/lib/postgresql/16/bin/initdb)")}"

cleanup() { [ -n "${TMP_PG:-}" ] && "$PG_BIN/pg_ctl" -D "$TMP_PG/data" -m immediate stop >/dev/null 2>&1 || true; }
trap cleanup EXIT

if [ -z "${DATABASE_URL:-}" ]; then
  TMP_PG="$(mktemp -d)"
  PORT="${PG_TEST_PORT:-54329}"
  "$PG_BIN/initdb" -D "$TMP_PG/data" -U postgres -A trust >/dev/null
  "$PG_BIN/pg_ctl" -D "$TMP_PG/data" -o "-p $PORT -k $TMP_PG -c listen_addresses=''" -l "$TMP_PG/log" -w start >/dev/null
  "$PG_BIN/createdb" -h "$TMP_PG" -p "$PORT" -U postgres travessia_test
  DATABASE_URL="postgresql://postgres@/travessia_test?host=$TMP_PG&port=$PORT"
  export DATABASE_URL
fi

LOCAL_SHIM=1 sh "$ROOT/scripts/migrate.sh"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$ROOT/seed/demo.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$ROOT/test/rls.sql"
