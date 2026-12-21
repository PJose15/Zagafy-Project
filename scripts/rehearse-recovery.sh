#!/usr/bin/env bash
# Without arguments, rehearse synthetic loss. With an archive, use a trusted
# digest and optional source fingerprint. Never accept a destination URL.
set -euo pipefail
umask 077
if [[ ${ZAGAFY_CLEAN_DRILL:-} != yes ]]; then
  exec env -i PATH="$PATH" LC_ALL=C ZAGAFY_CLEAN_DRILL=yes bash "$0" "$@"
fi
fail() { echo "[restore] $1" >&2; exit 1; }
if (( $# != 0 )); then
  [[ $# == 3 || $# == 4 ]] || fail 'Expected an absolute archive path, key path, trusted SHA-256 and optional source fingerprint.'
  archive=$1 key=$2 trusted=$3 expected=${4:-}
  [[ "$archive" == /* && -f "$archive" && "$key" == /* && -f "$key" ]] || fail 'Use absolute paths to existing files.'
  [[ $# == 3 || "$expected" =~ ^[a-f0-9]{64}$ ]] || fail 'Invalid source fingerprint.'
fi
cd "$(dirname "$0")/.."
for tool in initdb pg_ctl pg_dump pg_restore createdb createuser psql shasum age; do
  command -v "$tool" >/dev/null || fail "Missing $tool"
done

unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGSSLMODE PGPASSWORD PGPASSFILE DATABASE_URL
dir=$(mktemp -d /tmp/zagafy-recovery.XXXXXXXX)
export HOME="$dir" PGHOST="$dir" PGPORT=5432 PGUSER=zagafy_staging_owner PGDATABASE=postgres
cleanup() {
  if [[ -f "$dir/data/postmaster.pid" ]]; then
    pg_ctl -D "$dir/data" -m fast -w stop >/dev/null || { echo "Check the temporary cluster at $dir" >&2; exit 1; }
  fi
  rm -rf -- "$dir"
}
trap cleanup EXIT
initdb --locale=C --encoding=UTF8 -D "$dir/data" -U "$PGUSER" --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -D "$dir/data" -l "$dir/postgres.log" -o "-k $dir -c listen_addresses=''" -w start >/dev/null
query() { psql -X -qAtw --set ON_ERROR_STOP=on -d "$@"; }
if (( $# == 0 )); then
  source scripts/backup/synthetic.sh
fi

# Verify a private copy, then decrypt it completely before running pg_restore.
[[ "$trusted" =~ ^[0-9a-f]{64}$ ]] || fail 'Invalid checksum.'
decrypt() {
  local digest
  digest=$(shasum -a 256 < "$1") || return 1
  [[ "${digest%% *}" == "$2" ]] || return 1
  age -d -i "$3" -o "$4" "$1" 2>"$dir/decrypt.log"
}
cp "$archive" "$dir/input.age"
if (( $# == 0 )); then
  age-keygen -o "$dir/wrong.agekey" 2>"$dir/other.log"
  head -c 128 "$dir/input.age" > "$dir/truncated.age"
  short=$(shasum -a 256 < "$dir/truncated.age")
  if decrypt "$dir/input.age" "${short%% *}" "$key" "$dir/substituted" ||
     decrypt "$dir/input.age" "$trusted" "$dir/wrong.agekey" "$dir/wrong" ||
     decrypt "$dir/truncated.age" "${short%% *}" "$key" "$dir/short"; then
    fail 'Accepted the wrong checksum, identity or a truncated file.'
  fi
  echo '[restore] Rejected a substituted checksum, a wrong key and a truncated archive.'
fi
decrypt "$dir/input.age" "$trusted" "$key" "$dir/verified.dump" || fail 'Check archive integrity and the recovery key.'
createuser --no-superuser --no-createdb --no-createrole recovery_loader
createdb -O recovery_loader recovered
export PGUSER=recovery_loader PGDATABASE=recovered
# template1 already contains public. Omit only its CREATE SCHEMA entry.
pg_restore --list "$dir/verified.dump" | awk '!/^[0-9]+; [0-9]+ [0-9]+ SCHEMA - public /' > "$dir/restore.list"
pg_restore --use-list="$dir/restore.list" --exit-on-error --single-transaction --no-owner --no-privileges -w -d recovered \
  "$dir/verified.dump" 2>"$dir/restore.log" || {
  if (( $# == 0 )); then head -5 "$dir/restore.log" >&2; fi
  fail 'Isolated database restore failed.'
}

for migration in db/migrations/*.sql; do
  hash=$(shasum -a 256 < "$migration")
  echo "${hash%% *}"
done > "$dir/expected"
query recovered -c 'SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id' > "$dir/ledger"
cmp -s "$dir/expected" "$dir/ledger" || fail 'Migration hashes differ. Check the release revision.'
total=$(query recovered -c "SELECT count(*) FROM pg_tables WHERE schemaname IN ('public','drizzle')")
(( total >= 15 )) || fail 'Tables are missing.'
if [[ -n "$expected" ]]; then
  restored=$(bash scripts/backup/fingerprint.sh)
  [[ "$expected" == "$restored" ]] || fail 'Source and recovery rows differ.'
  echo "[restore] All $total table fingerprints match."
fi
# Test a new manuscript write and a revision in the recovery copy only.
version=$(query recovered <<'SQL'
BEGIN;
INSERT INTO users(id,email) VALUES ('recovery-smoke','recovery-smoke@example.invalid');
INSERT INTO stories(id,owner_id,title) VALUES ('recovery-smoke','recovery-smoke','Test');
INSERT INTO chapters(id,story_id,title,content) VALUES ('recovery-smoke','recovery-smoke','Test','Draft.');
UPDATE chapters SET content='Revision.',version=version+1 WHERE id='recovery-smoke' RETURNING version;
ROLLBACK;
SQL
)
[[ "$version" == 2 ]] || fail 'A new revision could not be saved.'
if (( $# == 0 )); then
  [[ "$(query recovered -c "UPDATE chapters SET version=version+1 WHERE id='z' RETURNING version")" == 4 ]]
fi
echo "[restore] Verified encrypted archive, migration ledger and revision write in a new isolated cluster."
