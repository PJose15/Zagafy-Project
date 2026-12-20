#!/usr/bin/env bash
# Local-only recovery rehearsal. Always create a new cluster on a private
# Unix socket. Never connect to an existing database or object store.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
for tool in initdb pg_ctl pg_dump createdb psql gzip shasum; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }
done

# A short socket path also works on macOS. Ignore inherited database settings.
dir=$(mktemp -d /tmp/zagafy-recovery.XXXXXXXX)
export PGHOST="$dir" PGPORT=5432 PGUSER=drill PGDATABASE=postgres
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGSSLMODE PGPASSWORD DATABASE_URL
cleanup() {
  if [[ -f "$dir/data/postmaster.pid" ]]; then
    pg_ctl -D "$dir/data" -m fast -w stop >/dev/null || return
  fi
  rm -rf -- "$dir"
}
trap cleanup EXIT
initdb --locale=C --encoding=UTF8 -D "$dir/data" -U drill --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -D "$dir/data" -l "$dir/postgres.log" -o "-k $dir -c listen_addresses=''" -w start >/dev/null
createdb draft
createdb recovered
query() { psql -X -qAt --set ON_ERROR_STOP=on -d "$@"; }
for migration in db/migrations/*.sql; do
  query draft -f "$migration"
done

query draft <<'SQL'
INSERT INTO users (id,email) VALUES ('owner','writer@example.test'),('reader','reader@example.test');
INSERT INTO stories (id,owner_id,title,state,version) VALUES
 ('book','owner','El faro','{"chapters":[{"id":"z"},{"id":"a"}]}',4);
INSERT INTO chapters (id,story_id,title,content,version,order_index) VALUES
 ('z','book','Prólogo',E'María llegó.\nEl mar en calma. 🌙',3,0),
 ('a','book','Epílogo','Fin.',1,1);
INSERT INTO chapter_versions (id,chapter_id,data) VALUES ('first','z','{"content":"Llegó."}');
INSERT INTO story_snapshots (id,story_id,name,data) VALUES ('copy','book','First draft','{"title":"El faro"}');
INSERT INTO story_collaborators (story_id,user_id,role) VALUES ('book','reader','reader');
INSERT INTO sync_tombstones (story_id,entity_type,entity_id) VALUES ('book','chapter','removed');
SQL

# Exercise the shipping export and readback code with a private local object
# stand-in. No AWS executable or bucket credentials are needed.
cat > "$dir/aws" <<'LOCAL'
#!/usr/bin/env bash
set -eu
case "$1 $2" in
  "s3 cp")
    if [[ "$4" == "-" ]]; then cat "$PGHOST/object.gz"; else cp "$3" "$PGHOST/object.gz"; fi ;;
  "s3 ls") exit 0 ;;
  *) exit 1 ;;
esac
LOCAL
chmod 700 "$dir/aws"
PATH="$dir:$PATH" TMPDIR="$dir" R2_BUCKET=drill R2_ENDPOINT=https://offline.invalid DATABASE_URL=draft \
  bash scripts/backup-db.sh > "$dir/log"
trusted=$(awk '/^\[backup\] Verified .* SHA-256 / {print $NF}' "$dir/log")
[[ "$trusted" =~ ^[0-9a-f]{64}$ ]]
verified() {
  local digest
  digest=$(shasum -a 256 < "$1") || return 1
  [[ "${digest%% *}" == "$trusted" ]] && gzip -t "$1"
}
printf 'SELECT 1;\n' | gzip > "$dir/wrong.gz"
if verified "$dir/wrong.gz"; then echo 'Accepted a substituted archive' >&2; exit 1; fi
verified "$dir/object.gz"

# Fingerprint the committed rows, including order, ownership and version data.
fingerprint() {
  local table
  for table in users stories chapters chapter_versions story_snapshots story_collaborators sync_tombstones; do
    echo "$table"
    query "$1" -c "SELECT to_jsonb(t)::text FROM $table t ORDER BY 1"
  done > "$dir/$1.rows"
  shasum -a 256 < "$dir/$1.rows"
}
expected=$(fingerprint draft)
query draft -c "DELETE FROM stories WHERE id='book'"
[[ "$(query draft -c 'SELECT count(*) FROM chapters')" == 0 ]]
[[ "$(query recovered -c "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" == 0 ]]
gzip -dc "$dir/object.gz" | PGOPTIONS='-c client_min_messages=warning' query recovered --single-transaction
[[ "$(fingerprint recovered)" == "$expected" ]]
[[ "$(query recovered -c "UPDATE chapters SET version=version+1 WHERE id='z' RETURNING version")" == 4 ]]
echo 'Recovery passed. Verified the archive, rejected a substitute, matched seven tables and saved a new revision.'
