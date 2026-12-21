#!/usr/bin/env bash
# Write one encrypted archive to a new path. The caller only needs a public key.
set -euo pipefail
umask 077
fail() { echo "[backup] $1" >&2; exit 1; }
[[ $# == 1 && "$1" == *.dump.age && ! -e "$1" && ! -L "$1" ]] || fail 'Choose a new .dump.age file.'
[[ ${BACKUP_RECIPIENT:-} =~ ^age1[a-z0-9]+$ ]] || fail 'One public age recipient is required.'
: "${PGHOST:?Missing staging host}"
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGSSLMODE DATABASE_URL
export PGDATABASE=zagafy_staging PGUSER=zagafy_backup PGPORT=5432 PGCONNECT_TIMEOUT=15
if [[ "$PGHOST" =~ ^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$ && "$PGHOST" != *-pooler.* ]]; then
  [[ -n "${PGPASSWORD:-}" || -n "${PGPASSFILE:-}" ]] || fail 'Missing reader login.'
  export PGSSLMODE=verify-full PGSSLROOTCERT=system PGCHANNELBINDING=require
elif [[ ! "$PGHOST" =~ ^/tmp/zagafy-recovery\.[a-zA-Z0-9]+$ || -n "${GITHUB_ACTIONS:-}" ]]; then
  fail 'Use the direct staging Neon host.'
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/zagafy-export.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
# Check effective privileges rather than trusting the role name alone.
count=$(psql -XqAtw -v ON_ERROR_STOP=1 2>"$work/check.log" <<'SQL'
SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('public','drizzle') AND c.relkind='r'
 HAVING current_user='zagafy_backup' AND current_database()='zagafy_staging'
    AND current_setting('transaction_read_only')='on'
    AND NOT EXISTS (SELECT FROM pg_roles WHERE rolname=current_user AND
      (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls))
    AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=current_user::regrole)
    AND bool_and(has_table_privilege(c.oid,'SELECT') AND NOT c.relrowsecurity
      AND NOT has_table_privilege(c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'));
SQL
) || fail 'Reader connection or access check failed.'
[[ "$count" =~ ^[0-9]+$ && "$count" -ge 15 ]] || fail 'Unexpected staging schema or reader privileges.'

pg_dump -w --format=custom --no-privileges --schema=public --schema=drizzle \
  --lock-wait-timeout=30s --file="$work/db.dump" 2>"$work/dump.log" || fail 'Database export failed.'
unset PGPASSWORD PGPASSFILE
pg_restore --list "$work/db.dump" > "$work/catalog" 2>"$work/list.log" || fail 'Invalid archive catalog.'
[[ $(grep -c ' TABLE DATA ' "$work/catalog") == "$count" ]] || fail 'Incomplete table data.'
for table in 'drizzle __drizzle_migrations' 'public users' 'public stories' 'public chapters' \
  'public chapter_versions' 'public story_snapshots' 'public story_collaborators' 'public sync_tombstones'; do
  grep -Fq " TABLE DATA $table " "$work/catalog" || fail 'Required data missing.'
done
# Read all compressed data. Listing the catalog alone cannot detect truncation.
pg_restore --file=/dev/null "$work/db.dump" 2>"$work/scan.log" || fail 'Unreadable archive.'
age -r "$BACKUP_RECIPIENT" -o "$work/secure" "$work/db.dump" 2>"$work/encrypt.log" || fail 'Encryption failed.'
[[ -s "$work/secure" ]] || fail 'Empty archive.'
# Use exclusive creation so a retry cannot overwrite an existing local backup.
(set -o noclobber; cat "$work/secure" > "$1") || fail 'Cannot create the encrypted output.'
