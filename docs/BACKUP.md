# Backup and recovery

The service targets a recovery point within one hour and a return to service within four hours. Measure both end to end. A quick branch creation alone does not meet either target.

## Before an incident

- Check the actual history window and latest recoverable timestamp for each database. During the December 2026 drill the staging project reported **six hours** of history. Production settings require independent verification.
- Review the [weekly workflow](../.github/workflows/backup.yml) and last uploaded object. The job runs Sundays at 03:00 UTC and supports manual dispatch. It requires `DATABASE_URL`, `R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` in Actions secrets. A weekly dump alone can miss almost seven days of changes.
- The [export script](../scripts/backup-db.sh) uses a private temporary file, checks gzip integrity and compares SHA-256 of the downloaded stream against the local dump. It prunes only matching weekly filenames older than 90 days after successful readback. Keep the digest and job ID in the private operations log. Alert on failed jobs and stale or missing objects.
- Limit dump access as strictly as the source database. Restrict retention and rehearse restoration quarterly and after database changes. Local unsynced edits need an author-held JSON backup. Stripe, authentication, analytics and deployment settings have separate recovery procedures.

## Local recovery rehearsal

Run `bash scripts/rehearse-recovery.sh` as an unprivileged user with the PostgreSQL server and client programs on PATH, plus gzip and shasum. The rehearsal was tested with PostgreSQL 18.7. For a hosted database, use [pg_dump](https://www.postgresql.org/docs/18/app-pgdump.html) from the same major version as the server or newer. Check the actual client in the scheduled job before relying on its backups.

The script starts a new cluster with TCP disabled and a private Unix socket. It migrates an empty database, writes a synthetic two-chapter book, runs the export script with a local stand-in for object storage and rejects a substituted archive. It then removes the synthetic source book, loads the verified backup into a separate empty database and compares seven tables, including access grants, version history and deletion receipts. A final write confirms the recovered chapter can advance. The temporary cluster and files are removed on exit.

Record the exact revision, PostgreSQL version and result. This checks the dump and restore path. Verify a real offsite object separately using the incident procedure below.

## Drill or incident

1. Record the incident time, previous good deployment, migration ledger, last known good write and affected systems. For an incident, coordinate a write freeze before cutover. Preserve the current database.
2. Create a new isolated branch at the last known good timestamp within the actual history window. For an offsite drill use a **fresh empty** isolated recovery database. Keep outgoing webhooks, mail and payment jobs disabled.
3. For a logical export, download the exact recorded object into private temporary storage, compare its digest with the trusted job log and test gzip integrity. The dump contains cleanup statements. Confirm the destination account, host and database are the disposable target before loading anything.

```sh
set -euo pipefail
gzip -t backup.sql.gz
shasum -a 256 backup.sql.gz
# Continue only after comparing the digest and verifying the empty target.
gzip -dc backup.sql.gz | psql -X --set ON_ERROR_STOP=on --single-transaction "${EMPTY_RECOVERY_DATABASE_URL:?}"
```

4. Compare migration hashes, counts and content fingerprints with the recorded point. Check story owners, chapters, versions, collaborator access, sync receipts and billing reconciliation. Inspect only synthetic content in the drill. Exercise sign-in, open, write, conflict resolution and recovery in a private app deployment against the recovery copy.
5. Verify compatibility with the previous application build before a rollback. Do not roll back a database merely to reverse a UI deployment. For a real incident, obtain cutover authorization, redirect the app, reconcile writes after the restore point and check for duplicate webhook processing before restoring normal traffic. Preserve a rollback path.
6. Record elapsed time through application verification, any lost interval, results, approver and expiry of temporary resources. Review the [current drill evidence](LAUNCH_VALIDATION.md).
