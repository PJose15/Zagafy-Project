#!/usr/bin/env bash
# One empty request per completed job. A missed run produces no heartbeat.
set -euo pipefail
if [[ ! ${BACKUP_HEARTBEAT_URL:-} =~ ^https://hc-ping\.com/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
  echo '[backup] A dedicated Healthchecks ping URL is required.' >&2
  exit 1
fi
suffix=/fail
if [[ ${1:-} == success ]]; then suffix=''; fi
# Keep the secret URL out of argv. Do not follow redirects or send job logs.
code=$(printf 'url = "%s%s"\n' "$BACKUP_HEARTBEAT_URL" "$suffix" |
  curl -q --config - --silent --max-time 10 --retry 2 --retry-max-time 30 --output /dev/null --write-out '%{http_code}') || code=000
if [[ "$code" != 200 ]]; then
  echo '[backup] The independent monitor did not acknowledge this run.' >&2
  exit 1
fi
echo '[backup] Monitor acknowledged the job outcome.'
