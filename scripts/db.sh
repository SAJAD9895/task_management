#!/usr/bin/env bash
# Database helpers. Reads .env.local (never prints secrets).
#   npm run db:push    apply pending migrations in supabase/migrations to the linked project
#   npm run db:smoke   live tenant-isolation smoke test (runs in a transaction, rolled back)
#   npm run db:types   regenerate src/lib/supabase/database.types.ts (needs SUPABASE_ACCESS_TOKEN)
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -f .env.local ]]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env.local
  set +a
fi

require() {
  if [[ -z "${!1:-}" ]]; then
    echo "Missing $1 in .env.local — see docs/SUPABASE_SETUP.md" >&2
    exit 1
  fi
}

case "${1:-}" in
  push)
    require SUPABASE_DB_URL
    npx --yes supabase@3 db push --remote "$SUPABASE_DB_URL" "${@:2}"
    ;;
  smoke)
    require SUPABASE_DB_URL
    psql "$SUPABASE_DB_URL" -X -q -v ON_ERROR_STOP=1 -f supabase/tests/live-smoke.sql
    ;;
  types)
    require NEXT_PUBLIC_SUPABASE_URL
    require SUPABASE_ACCESS_TOKEN
    ref=$(node -e 'console.log(new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host.split(".")[0])')
    npx --yes supabase@3 gen types typescript --project-id "$ref" --schema public > src/lib/supabase/database.types.ts
    echo "Wrote src/lib/supabase/database.types.ts — run npm run typecheck"
    ;;
  *)
    echo "usage: scripts/db.sh push|smoke|types" >&2
    exit 1
    ;;
esac
