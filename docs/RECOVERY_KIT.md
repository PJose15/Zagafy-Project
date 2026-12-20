# Zagafy staging recovery on another computer

Use a trusted machine with disk encryption, a normal user account, Bash, shasum, age 1.4 and PostgreSQL 18 client and server tools on PATH. Keep the machine isolated from live services. Do not run the scripts as root. No account passwords, app tokens or reader login belong in this folder.

1. Obtain the dated `.recovery.zip` and separate `recovery-key.age`. Use the passphrase you stored independently. Never give it to support or enter it on a website.
2. Check both SHA-256 values against the independent record before extracting or running any code. On macOS use `shasum -a 256` followed by the filename. Stop on any mismatch or if the only available record came from the same storage account.
3. Extract the ZIP into a new empty private directory, place the encrypted key alongside `staging.dump.age` and open a terminal there. The following drill uses the encrypted key directly. It does not require a Git checkout, npm, Neon, Cloudflare or a live application login.

```sh
umask 077
bash scripts/rehearse-recovery.sh "$PWD/staging.dump.age" "$PWD/recovery-key.age" \
  "$(cat archive.sha256)" "$(cat rows.sha256)"
```

Enter the passphrase at the age prompt. The drill checks the archive, loads it into a disposable PostgreSQL cluster on a private socket, verifies migration hashes and table contents, then tests a revision. It removes the test database on exit. A failure leaves the source backup intact. Check the passphrase, archive, matching release and tool versions before trying again.

## Actual recovery

Preserve the old environment. Choose the newest verified recovery point and its matching migration files. This kit contains one fixed staging snapshot. Review the gap against the incident time and preserve newer author-held copies. Treat restored SQL as executable code.

Restore only to a new, empty and isolated database under incident-owner supervision. Authenticate the entire archive before loading it. Follow the same restricted-role and atomic restore steps as the rehearsal. Recreate privileges and provider configuration separately. Verify ownership, sync, deletion receipts, revision history and sign-in on a private deployment with outbound integrations disabled. Reconcile queued edits before traffic resumes. Obtain explicit approval for cutover and keep a rollback path.

If the old device may be compromised, use a separate trusted device to secure provider access, review sessions, revoke exposed credentials and issue replacements. Retain old decryption identities until the last dependent archive is retired. Never use a shared or anonymous workspace as a substitute for sign-in.
