#!/usr/bin/env bash
# Explicit allowlist. The encrypted recovery identity travels as a separate file.
set -euo pipefail
umask 077
fail() { echo "[kit] $1" >&2; exit 1; }
[[ $# == 4 ]] || fail 'Supply an absolute archive path, trusted SHA-256, row fingerprint and absolute output path.'
archive=$1 digest=$2 fingerprint=$3 output=$4
[[ "$archive" == /*.dump.age && -f "$archive" && ! -L "$archive" ]] || fail 'Expected a regular encrypted archive.'
[[ "$digest" =~ ^[0-9a-f]{64}$ && "$fingerprint" =~ ^[0-9a-f]{64}$ ]] || fail 'Invalid receipt.'
[[ "$output" == /*.recovery.zip && ! -e "$output" && ! -L "$output" ]] || fail 'Choose a new absolute .recovery.zip path.'
cd "$(dirname "$0")/../.."
work=$(mktemp -d "$(dirname "$output")/.kit.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
unset ZIPOPT UNZIP UNZIPOPT
mkdir -p "$work/kit/scripts/backup" "$work/kit/db/migrations"
cp "$archive" "$work/kit/staging.dump.age"
hash=$(shasum -a 256 < "$work/kit/staging.dump.age")
[[ "${hash%% *}" == "$digest" ]] || fail 'Backup does not match the independent receipt.'
age-inspect --json "$work/kit/staging.dump.age" >/dev/null 2>&1 || fail 'Expected an age archive.'
cp scripts/rehearse-recovery.sh "$work/kit/scripts/"
cp scripts/backup/fingerprint.sh "$work/kit/scripts/backup/"
cp db/migrations/*.sql "$work/kit/db/migrations/"
cp docs/RECOVERY_KIT.md "$work/kit/README.md"
printf '%s\n' "$digest" > "$work/kit/archive.sha256"
printf '%s\n' "$fingerprint" > "$work/kit/rows.sha256"
(
  cd "$work/kit"
  zip -q -X ../kit.zip README.md archive.sha256 rows.sha256 staging.dump.age \
    scripts/rehearse-recovery.sh scripts/backup/fingerprint.sh db/migrations/*.sql
  unzip -tq ../kit.zip >/dev/null
)
ln "$work/kit.zip" "$output" || fail 'Cannot publish new kit.'
echo '[kit] Record this ZIP checksum outside the storage account.'
shasum -a 256 < "$output"
