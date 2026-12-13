#!/bin/sh
# Aplica as migrations e os dados iniciais num banco PostgreSQL.
# Uso:  DATABASE_URL=postgresql://... sh scripts/aplicar.sh
# No Supabase, a migration 0000 (shim local) NÃO é aplicada; use LOCAL_SHIM=1 só em Postgres local.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
: "${DATABASE_URL:?Defina DATABASE_URL}"
if [ "${LOCAL_SHIM:-0}" = "1" ]; then
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$ROOT/migrations/0000_shim_local.sql"
fi
for f in "$ROOT"/migrations/000[1-9]_*.sql; do
  # o agendador usa pg_cron e pg_net, que só existem no Supabase
  if [ "${LOCAL_SHIM:-0}" = "1" ] && grep -q "pg_cron" "$f"; then continue; fi
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$f"
done
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$ROOT/seed.sql"
echo "Banco pronto."
