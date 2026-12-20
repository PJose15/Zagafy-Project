# Staging backups and recovery

The recovery goals are at most **one hour of lost writes** and **four hours to restore service**. Measure these from the last recoverable write and through application verification. The staging rehearsal measures only the database portion.

The [workflow](../.github/workflows/backup.yml) is a launch change. GitHub runs [scheduled workflows on the default branch](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). While this change is in a draft, only CI's synthetic test runs on pull requests. A green historical job that skipped the upload provides no recovery point.

## What is protected

The dedicated reader exports the staging database's public and Drizzle schemas in one PostgreSQL custom dump. This includes manuscripts, revision history, access grants, deletion receipts and the migration ledger. The export checks read permissions, required data entries and archive readability. It encrypts with a single public [age recipient](https://github.com/FiloSottile/age/releases/tag/v1.4.0) before contacting storage. Only the encrypted file goes to R2. A fresh download must match its SHA-256 before the job reports success.

An unsynced edit exists only on the author's device until uploaded. Keep author-held JSON exports available. The dump excludes database roles, extensions outside the selected schemas, external identity services, payment providers, keys, deployment settings and any external files. Recover them separately.

## Configure before launch

1. Use the direct, unpooled endpoint for the isolated staging database. Run [create-reader.sql](../scripts/backup/create-reader.sql) once as its owner and set a fresh password privately with `\password zagafy_backup` in psql. Skip creation if the reader already exists. Verify SELECT on every required table and sequence, no role memberships and no writing privileges. This setup grants future reads on tables and sequences the same owner creates in the two schemas. Check again after migrations or ownership changes. [Neon roles created in SQL](https://neon.com/docs/manage/roles) avoid console administrator membership.
2. Keep the private recovery identity on the designated recovery machine. Maintain a second verified copy in a separately controlled, offline recovery vault before relying on offsite recovery. Use `age-keygen -y recovery.agekey` to derive the **public** recipient. Test the replacement before rotating and retain old identities while any of their archives remain. Never send private keys, connection strings, manuscript rows or unencrypted dumps to Actions, public issues or chat.
3. Provision a dedicated private R2 Standard bucket with public access disabled. Scope an [Object Read & Write token](https://developers.cloudflare.com/r2/api/s3/tokens/) to that bucket. Use a separate read-only credential for recovery. Verify the [account-wide allowance](https://developers.cloudflare.com/r2/pricing/) including other buckets before enabling. The script stops above 1 GB per archive or 9 GB in the dedicated bucket. Those guards cannot cap charges for an entire account.
4. Check the enabled [bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/) and [lifecycle rules](https://developers.cloudflare.com/r2/buckets/object-lifecycles/) against the table below. Verify that the bucket is private and that only the approved prefixes have expiry rules. Keep rule administration separate from the uploader. An administrator can change a lock. The workflow has no pruning step.
5. Create the GitHub environment `staging-backups` restricted to the default branch. Provide the environment secrets below only at activation. Keep database, storage and monitor secrets separated from the application and pull requests. A dispatch from another branch must fail before requesting the environment.
6. Use two independent [Healthchecks checks](https://healthchecks.io/docs/) with email delivery to the release owner. Allow 30 minutes plus 15 minutes of grace between verified uploads, and 24 hours plus one hour of grace between verified daily copies. Enable GitHub Actions failure notifications as a second channel. Leave the checks dormant while the workflow is in draft.

## Retention in staging

| Object prefix | Deletion and overwrite lock | Lifecycle expiry |
| --- | --- | --- |
| `staging/v1/` | Indefinite | None |
| `staging/v2/frequent/` | 2 days | 3 days |
| `staging/v2/daily/` | 90 days | 91 days |

Age runs from object creation in R2. Lifecycle deletion is asynchronous. Verify that a new upload has deletion disabled and that the original v1 copy remains protected. Inspect the first expired keys after the expected lifecycle processing window. Investigate any early loss or continued growth. Never shorten a lock to make a test pass.

The schedule has 48 slots per UTC day. The 03:17 UTC event selects the daily tier even if the runner starts late. The other runs at minutes 17 and 47 use the frequent tier. A manual dispatch defaults to frequent and can explicitly select daily. The workflow warns at 8 GB or if the current archive size projected across the retention window plus one extra day reaches the 9 GB limit. Check actual account usage separately.

## Activate and prove monitoring

1. Confirm the owner email route on both checks. Test a failure, a missed heartbeat and recovery on a dedicated drill check. Never share ping URLs or send manuscript content, job logs or credentials to the monitor.
2. At launch, enable the two checks and dispatch a daily backup from the default branch. Verify its remote checksum and both timestamps in Healthchecks. Confirm the next frequent upload advances only the half-hourly check. Observe two consecutive scheduled runs and the next scheduled daily copy.
3. Check offsite recovery from a scheduled download. Keep an independent receipt. Verify the daily check still detects a skipped daily run even when frequent uploads succeed.

The notification step requires a successful archive step and its matching verified tier. A failed, skipped or cancelled archive signals failure if the runner can still execute the notification. An absent runner, dead network or disabled workflow must be caught by missed heartbeats. A missing or mismatched receipt also fails the workflow. The [ping response](https://healthchecks.io/docs/http_api/) must contain `OK` with HTTP 200. The check history and email receipt establish delivery.

| Environment secret | Value |
| --- | --- |
| `BACKUP_PGHOST` | Direct Neon hostname only |
| `BACKUP_PGPASSWORD` | Password for the staging reader only |
| `BACKUP_RECIPIENT` | One public age recipient |
| `R2_ENDPOINT` | HTTPS account endpoint ending in `.r2.cloudflarestorage.com` |
| `R2_BUCKET` | Dedicated private Standard bucket name |
| `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` | Bucket-scoped S3 credentials |
| `BACKUP_HEARTBEAT_URL` | UUID ping URL on `hc-ping.com` for every verified upload |
| `BACKUP_DAILY_HEARTBEAT_URL` | Distinct UUID ping URL on `hc-ping.com` for daily copies |

## Respond to an alert

- For a daily-only alert, check the 03:17 UTC event and the latest long-retention object. Dispatch a daily copy once the problem is corrected. A frequent run alone cannot resolve that alert.
- Check the last independently recorded object key, start time and digest. A failed upload or failed readback is unverified even if an object exists. Preserve all older objects.
- Check the failing stage, current Neon history window, role privileges, storage usage and monitoring channel. The reader requires certificate verification and channel binding. Correct the dependency, rerun from the default branch and confirm the remote copy. If the job fails before notification, the missing heartbeat should still alert.
- At 45 minutes since a confirmed recovery point, escalate to the release owner and secure a new encrypted copy on approved storage. At one hour, record a missed recovery goal. Never suppress an alert by sending a manual success ping.
- Record job ID, start time, exact object key, SHA-256, application revision and last known recoverable write in an independent operations log. Keep that log available if R2 or GitHub is unavailable.

## Recover without the original computer

On the owner’s trusted encrypted computer, use a private directory containing the original `recovery.agekey` and its matching `recipient.txt`. Back up the key under a separate long, unique passphrase. Keep the passphrase in an independent password manager or a secure physical record that remains available without the laptop, storage account or primary email. Never supply it in a request, command argument or environment variable.

```sh
bash scripts/backup/seal-key.sh "$PRIVATE_DIRECTORY"
bash scripts/backup/make-recovery-kit.sh "$VERIFIED_DOWNLOAD" "$TRUSTED_SHA256" \
  "$SOURCE_FINGERPRINT" "$PRIVATE_DIRECTORY/staging.recovery.zip"
```

The first command asks for the passphrase in the terminal and tests the decrypted key against the original before publishing `recovery-key.age`. The second packages a verified encrypted snapshot, the matching SQL migrations, the digest and row baseline, a standalone rehearsal and [instructions](RECOVERY_KIT.md). It includes neither the recovery identity nor credentials. Only package a download whose source baseline, retention and storage destination were approved. Use separate filenames for successive recovery points.

Record the SHA-256 of each file outside the storage account. Store only the ZIP and the separately encrypted `recovery-key.age` in an owner-only destination, verify permissions, download both, then compare their hashes with the external record. Follow the enclosed instructions using those downloads and the independently held passphrase. Do not retire an older identity until every dependent backup has expired or a replacement recovery path has been tested.

A second cloud account does not provide offline access. Keep a tested disconnected copy as well. Refresh the kit after migrations, key rotation and material changes. Record its capture time, retention scope and restoration evidence. If it is older than the regular recovery target, report the actual gap before using it.

## Local recovery rehearsal

Use an unprivileged account with the PostgreSQL 18 server and client programs on PATH, age 1.4 including age-inspect, Bash, Python 3, zip, unzip and shasum. The [rehearsal](../scripts/rehearse-recovery.sh) starts a fresh cluster on a private Unix socket with TCP disabled. It never accepts a target database URL. It removes its cluster and working files on exit.

```sh
bash scripts/rehearse-recovery.sh
```

This creates a synthetic owner, reader and multilingual manuscript, uses the real export and encryption commands and substitutes local object storage. It deletes the synthetic source book and tests truncated ciphertext, an incorrect identity and a mismatched digest. The recovered migration hashes and ordered row fingerprints must match. The test also saves a revision in the recovered database. A separate disposable identity is protected with a synthetic passphrase. The portable recovery test rejects a mistyped passphrase and a substituted digest, checks the complete file allowlist and restores the extracted bundle using only the encrypted identity.

### Verify an actual R2 object

Use a trusted, isolated recovery machine and the code revision matching the dump's migration ledger. An archive can contain [executable SQL](https://www.postgresql.org/docs/18/app-pgdump.html). Use a separately trusted digest from the job record. Never rely on a digest provided only by the storage account. Set AWS credentials through the read-only recovery profile. Use absolute paths for the private key and encrypted file.

```sh
set -euo pipefail
umask 077
work=$(mktemp -d /tmp/zagafy-readback.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
aws s3api get-object --region auto --endpoint-url "${R2_ENDPOINT:?}" \
  --bucket "${R2_BUCKET:?}" --key "${RECORDED_OBJECT_KEY:?}" "$work/retrieved.dump.age" >/dev/null
bash scripts/rehearse-recovery.sh "$work/retrieved.dump.age" \
  "${RECOVERY_KEY_FILE:?}" "${RECORDED_SHA256:?}"
```

Supply a fourth argument to match a known fingerprint from [fingerprint.sh](../scripts/backup/fingerprint.sh) during a controlled drill with stable source data. Without one, record that only integrity, restoration, migrations, minimum table count and the test write were verified. Run a real offsite drill before launch, after material changes and at least quarterly.

## Incident recovery and cutover

1. Record the incident, freeze writes when authorized and preserve the current database. Check the actual Neon history window. A separate point-in-time recovery branch can recover fresher data within that window. An offsite archive provides an independent path.
2. Verify the selected archive as above. Load only into a **new, empty, isolated** database with external integrations disabled. Use the verified digest, fully authenticate decryption before restoration, and follow the rehearsal's catalog filter to omit only the existing public schema creation. Load as a restricted role with `pg_restore --single-transaction --exit-on-error --no-owner --no-privileges`. Recreate the approved application privileges separately.
3. Validate migrations, ownership, manuscript text, access controls, history, tombstones and the last committed write. Use a private deployment to exercise sign-in, open, save, conflict handling and recovery. Rehearse the previous application build. Preserve a rollback option.
4. Obtain explicit cutover approval. Reconcile later writes and external event processing before opening traffic. Measure the actual lost interval and time through application recovery. Record results, owners, temporary resource cleanup and any remaining gaps in [launch validation](LAUNCH_VALIDATION.md).
