#!/usr/bin/env bash
# A missing job produces no heartbeat. Never send job logs or an archive name.
set -euo pipefail
regular=${BACKUP_HEARTBEAT_URL:-}
daily=${BACKUP_DAILY_HEARTBEAT_URL:-}
unset BACKUP_HEARTBEAT_URL BACKUP_DAILY_HEARTBEAT_URL
valid() {
  [[ "$1" =~ ^https://hc-ping\.com/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]
}
ping() {
  local response
  # The URL stays off argv. Healthchecks can return HTTP 200 for ignored pings.
  response=$(printf 'url = "%s%s"\n' "$1" "$suffix" |
    curl -q --config - --silent --max-time 10 --retry 2 --retry-max-time 30 \
      --max-filesize 1024 --write-out '\n%{http_code}') || return 1
  [[ "$response" == $'OK\n200' || "$response" == $'OK\n\n200' ]]
}

status=0
suffix=/fail
if [[ ${BACKUP_TIER:-} != frequent && ${BACKUP_TIER:-} != daily ]]; then
  echo '[backup] Invalid job tier.' >&2
  status=1
elif [[ ${1:-} == success ]]; then
  if [[ ${VERIFIED_TIER:-} == "$BACKUP_TIER" ]]; then
    suffix=''
  else
    echo '[backup] Missing matching readback receipt.' >&2
    status=1
  fi
fi
if ! valid "$regular" || ! valid "$daily" || [[ "$regular" == "$daily" ]]; then
  echo '[backup] Two distinct Healthchecks ping URLs are required.' >&2
  status=1
  suffix=/fail
fi
# A frequent success must never clear an outage of the long-retention tier.
if valid "$regular" && ! ping "$regular"; then
  echo '[backup] The half-hourly monitor did not acknowledge this run.' >&2
  status=1
fi
if [[ ${BACKUP_TIER:-} == daily && "$daily" != "$regular" ]] && valid "$daily" && ! ping "$daily"; then
  echo '[backup] The daily monitor did not acknowledge this run.' >&2
  status=1
fi
if (( status == 0 )); then echo '[backup] Monitor acknowledged the job outcome.'; fi
exit "$status"
