#!/usr/bin/env bash
# Database tests for the check-in / sign-up safeguards (16S).
# Needs a local PostgreSQL 16 (psql, initdb, pg_ctl). It starts a throwaway server in a
# temp folder (nothing is installed or changed), applies tests/db/supabase_stubs.sql and
# supabase_schema.sql twice (the schema must be re-runnable), then runs safeguards.test.sql.
#
#   npm run test:db            (set PG_BIN if PostgreSQL's bin folder is not on PATH)
set -euo pipefail
cd "$(dirname "$0")/../.."

if [ -z "${PG_BIN:-}" ]; then
  for d in /usr/lib/postgresql/16/bin /usr/lib/postgresql/*/bin; do [ -x "$d/initdb" ] && PG_BIN="$d" && break; done
fi
[ -n "${PG_BIN:-}" ] && export PATH="$PG_BIN:$PATH"
command -v initdb >/dev/null || { echo "PostgreSQL not found. Install it or set PG_BIN." >&2; exit 1; }

DIR="$(mktemp -d)"
PORT="${PG_TEST_PORT:-54329}"
# initdb refuses to run as root: run the server as 'postgres' then
RUN=""; if [ "$(id -u)" = 0 ]; then chown postgres "$DIR"; RUN="su postgres -c"; PGPATH="$PATH"; fi
as() { if [ -n "$RUN" ]; then $RUN "export PATH=$PGPATH; $*"; else bash -c "$*"; fi; }
cleanup() { as "pg_ctl -D '$DIR/data' -m immediate stop >/dev/null 2>&1 || true"; rm -rf "$DIR"; }
trap cleanup EXIT

export PATH
as "initdb -D '$DIR/data' -A trust -U postgres >/dev/null"
as "pg_ctl -D '$DIR/data' -o \"-p $PORT -k '$DIR' -c listen_addresses=''\" -l '$DIR/log' -w start >/dev/null"
PSQL="psql -h $DIR -p $PORT -U postgres -X -q -v ON_ERROR_STOP=1"
as "createdb -h '$DIR' -p $PORT -U postgres cbtest"

$PSQL -d cbtest -f tests/db/supabase_stubs.sql 2>&1 | grep -v "NOTICE\|wal_level\|HINT" || true
for pass in 1 2; do
  $PSQL -d cbtest -f supabase_schema.sql 2>&1 | grep -E "ERROR|FATAL" && { echo "supabase_schema.sql failed (run $pass)" >&2; exit 1; } || true
done
$PSQL -d cbtest -f tests/db/safeguards.test.sql 2>&1 | grep -E "^psql:.*(ok|FAIL)|ok - |FAIL|ERROR|passed" | sed -E 's/^psql:[^ ]+ NOTICE:  //; s/^NOTICE:  //'
exit "${PIPESTATUS[0]}"
