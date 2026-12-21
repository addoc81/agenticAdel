#!/usr/bin/env bash
# Applique les migrations sur une base Postgres locale temporaire et vérifie l'isolation des comptes.
set -euo pipefail
cd "$(dirname "$0")/.."
DB="dossia_test_$$"
PSQL=(su postgres -c)
if ! pg_lsclusters 2>/dev/null | grep -q online; then pg_ctlcluster 16 main start; sleep 2; fi
cleanup() { su postgres -c "dropdb --if-exists $DB" >/dev/null 2>&1 || true; }
trap cleanup EXIT
su postgres -c "createdb $DB"
run() { su postgres -c "psql -X -q -v ON_ERROR_STOP=1 -d $DB -f '$1'"; }
TMP=$(mktemp -d); chmod 755 "$TMP"
for f in supabase/tests/auth_shim.sql supabase/migrations/*.sql supabase/tests/rls_test.sql supabase/tests/rpc_test.sql; do
  cp "$f" "$TMP/"; chmod 644 "$TMP/$(basename "$f")"
  run "$TMP/$(basename "$f")" || { echo "Échec : $f"; exit 1; }
done
rm -rf "$TMP"
