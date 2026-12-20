# Sourced only inside the rehearsal's fresh, private cluster.
[[ ${ZAGAFY_CLEAN_DRILL:-} == yes && ${dir:-} =~ ^/tmp/zagafy-recovery\.[a-zA-Z0-9]+$ &&
   "$PGHOST" == "$dir" && -f "$dir/data/postmaster.pid" ]] || exit 1
createdb -O zagafy_staging_owner zagafy_staging
query zagafy_staging -c 'CREATE SCHEMA drizzle; CREATE TABLE drizzle.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL);'
for migration in db/migrations/*.sql; do
  query zagafy_staging -f "$migration"
  hash=$(shasum -a 256 < "$migration")
  query zagafy_staging -c "INSERT INTO drizzle.__drizzle_migrations (hash) VALUES ('${hash%% *}')"
done
query zagafy_staging -f scripts/backup/create-reader.sql

query zagafy_staging <<'SQL'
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

# Only the transport is replaced. Use the same reader, dump and encryption as staging.
cat > "$dir/aws" <<'LOCAL'
#!/usr/bin/env bash
set -eu
[[ "$1" == s3api ]] || exit 1
case "$2" in
  list-objects-v2) echo 0 ;;
  put-object)
    [[ "$3" == --key && "$5" == --body && "$7" == --if-none-match && "$8" == '*' ]] || exit 1
    cp "$6" "$TMPDIR/object.dump.age"
    echo "$4" > "$TMPDIR/key" ;;
  get-object)
    [[ "$4" == "$(cat "$TMPDIR/key")" ]] || exit 1
    cp "$TMPDIR/object.dump.age" "$5" ;;
  *) exit 1 ;;
esac
LOCAL
chmod 700 "$dir/aws"
key="$dir/recovery.agekey"
age-keygen -o "$key" 2>"$dir/key.log"
export BACKUP_RECIPIENT
BACKUP_RECIPIENT=$(age-keygen -y "$key")
archive="$dir/object.dump.age"
expected=$(PGDATABASE=zagafy_staging bash scripts/backup/fingerprint.sh)
PATH="$dir:$PATH" TMPDIR="$dir" R2_BUCKET=drill R2_ENDPOINT=https://00000000000000000000000000000000.r2.cloudflarestorage.com \
  AWS_ACCESS_KEY_ID=fixture AWS_SECRET_ACCESS_KEY=fixture bash scripts/backup-db.sh > "$dir/log"
trusted=$(awk '/^\[backup\] Verified .* SHA-256 / {print $NF}' "$dir/log")
python3 scripts/backup/test-kit.py "$trusted" "$expected"
query zagafy_staging -c "DELETE FROM stories WHERE id='book'"
[[ "$(query zagafy_staging -c 'SELECT count(*) FROM chapters')" == 0 ]] || exit 1
