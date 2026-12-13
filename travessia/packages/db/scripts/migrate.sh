#!/bin/sh
# Aplica as migrations em ordem.
# Em Postgres local/CI (fora do Supabase), defina LOCAL_SHIM=1 para criar auth.users, auth.uid() e os papéis.
set -eu
: "${DATABASE_URL:?defina DATABASE_URL}"
DIR="$(cd "$(dirname "$0")/../migrations" && pwd)"
for f in "$DIR"/*.sql; do
  case "$(basename "$f")" in
    0000_*) [ "${LOCAL_SHIM:-0}" = "1" ] || continue ;;
  esac
  echo "→ $(basename "$f")"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$f"
done
echo "migrations aplicadas"
