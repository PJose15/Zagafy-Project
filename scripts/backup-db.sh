#!/usr/bin/env bash
# Staging only. Never delete older objects or upload a plaintext dump.
set -euo pipefail
umask 077
fail() { echo "[backup] $1" >&2; exit 1; }
: "${R2_BUCKET:?Missing private R2 bucket}" "${AWS_ACCESS_KEY_ID:?Missing R2 access key}" "${AWS_SECRET_ACCESS_KEY:?Missing R2 secret}"
[[ "$R2_BUCKET" =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]] || fail 'Invalid bucket.'
[[ ${R2_ENDPOINT:-} =~ ^https://[0-9a-f]{32}\.r2\.cloudflarestorage\.com$ ]] || fail 'Use the R2 account endpoint.'
work=$(mktemp -d "${TMPDIR:-/tmp}/zagafy-db.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
started=$(date -u +%Y%m%dT%H%M%SZ)
tier=${BACKUP_TIER-frequent}
case "$tier" in
  frequent|daily) ;;
  *) fail 'Unknown retention tier.' ;;
esac
archive="$work/database.dump.age"
env -u AWS_ACCESS_KEY_ID -u AWS_SECRET_ACCESS_KEY bash "$(dirname "$0")/backup/export.sh" "$archive"
unset PGPASSFILE PGPASSWORD PGHOST DATABASE_URL
sha=$(shasum -a 256 < "$archive")
digest=${sha%% *}
object="staging/v2/$tier/$started-$digest.dump.age"

export AWS_REGION=auto AWS_DEFAULT_REGION=auto AWS_PAGER='' AWS_EC2_METADATA_DISABLED=true
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
r2() { aws s3api "$@" --bucket "$R2_BUCKET" --endpoint-url "$R2_ENDPOINT" 2>"$work/aws.log"; }
# Bound this dedicated bucket. R2's account-wide allowance must be checked separately.
used=$(r2 list-objects-v2 --query 'sum(Contents[].Size || `[]`)' --output json) || fail 'Cannot check storage usage.'
bytes=$(wc -c < "$archive")
[[ "$used" =~ ^[0-9]+$ ]] && (( bytes > 0 && bytes <= 1000000000 && used + bytes <= 9000000000 )) || fail 'Storage budget exceeded or unavailable.'
# 47 frequent copies/day, one daily copy and a day of lifecycle slack.
if (( used + bytes >= 8000000000 || bytes * (47 * 4 + 92) >= 9000000000 )); then
  echo '::warning::Check R2 capacity and lifecycle processing before the 9 GB stop.'
fi
r2 put-object --key "$object" --body "$archive" --if-none-match '*' >/dev/null || fail 'Upload failed.'
r2 get-object --key "$object" "$work/download" >/dev/null || fail 'Readback failed.'
remote=$(shasum -a 256 < "$work/download")
[[ "$remote" == "$sha" ]] || fail 'Readback checksum mismatch.'
echo "[backup] Verified $object SHA-256 $digest"
if [[ -n ${GITHUB_OUTPUT:-} ]]; then
  printf 'verified_tier=%s\n' "$tier" >> "$GITHUB_OUTPUT"
fi
