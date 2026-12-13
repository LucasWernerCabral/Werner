#!/bin/sh
# Sobe um PostgreSQL temporário, aplica migrations + dados iniciais e roda os testes das regras de acesso.
# Requer PostgreSQL 15+ (initdb, pg_ctl, psql) no PATH ou em $PG_BIN.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PG_BIN="${PG_BIN:-$(dirname "$(command -v initdb 2>/dev/null || echo /usr/lib/postgresql/16/bin/initdb)")}"
TMP_PG="$(mktemp -d)"
cleanup() { "$PG_BIN/pg_ctl" -D "$TMP_PG/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP_PG"; }
trap cleanup EXIT
PORT="${PG_TEST_PORT:-54331}"
"$PG_BIN/initdb" -D "$TMP_PG/data" -U postgres -A trust >/dev/null
"$PG_BIN/pg_ctl" -D "$TMP_PG/data" -o "-p $PORT -k $TMP_PG -c listen_addresses=''" -l "$TMP_PG/log" -w start >/dev/null
"$PG_BIN/createdb" -h "$TMP_PG" -p "$PORT" -U postgres passagens_teste
DATABASE_URL="postgresql://postgres@/passagens_teste?host=$TMP_PG&port=$PORT"
export DATABASE_URL
LOCAL_SHIM=1 sh "$ROOT/scripts/aplicar.sh" >/dev/null
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$ROOT/test/regras.sql"
