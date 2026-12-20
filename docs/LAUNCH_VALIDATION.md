# Phase 13 launch decision

**Hold production promotion.** This record covers the Folio draft candidate in [PR 131](https://github.com/PJose15/Zagafy-Project/pull/131). The PR records the tested revision and CI links. Refresh the evidence for any new deployment. The drill took place on December 18, 2026 in Puerto Rico, December 19 UTC.

## Evidence collected

| Area | What ran | Boundary |
| --- | --- | --- |
| Account registration | Real Svix signature verification over generated Clerk events in an isolated PostgreSQL database. An invalid signature was rejected, duplicate creation sent one simulated welcome and a later profile edit survived replay. A second user could neither mount the bound workspace nor sync through a stale session. | No hosted signup, email verification or OAuth exercised. |
| Cloud sync | All eight migration SHA-256 values matched the staging ledger. PGlite ran migrations from scratch. The app uploaded an existing book and opened it into a fresh IndexedDB store. API tests exercised concurrency, conflicts, deletions and recovery. The staging runner's database paths passed against the real route handlers, including cleanup on a failed pull. | Local PostgreSQL with test identity and model adapters. No authenticated network round trip through Vercel. |
| Billing | A signed Stripe test fixture passed through the webhook and database transaction. Replay left one event and one upgrade. The staging checks rejected live keys and events. | Stripe subscription lookup and mail delivery were simulated. No Checkout payment submitted. |
| AI | Route tests exercised quota, helper grants and failure paths. Staging checks reject absent provider configuration. | No live Gemini or Anthropic response observed. |
| Browser recovery | A synthetic offline edit was saved, exported, opened in a different phone-sized browser context and compared after reload in Chrome and WebKit. English and accented Spanish text were preserved. | This is recovery from an author-held JSON file. |
| Backup safeguards | A private R2 download passed the independent checksum, database restore and sync checks. All 15 tables matched staging. | Scheduled runs, actual lifecycle removal, independent key recovery and end-to-end alert delivery remain launch checks. |

The full local suite passed 3,144 tests in 236 files. ESLint, TypeScript and the optimized build passed. The dependency audit reported zero vulnerabilities in the tested installation. The local build used cached font files. Hosted APIs correctly refused an export with authentication unconfigured. With explicit local-only embed mode the browser run passed 55 Chrome checks and 20 selected WebKit checks, including real PDF, Word and EPUB downloads in Chrome. Automated desktop Bindery and phone Lamplight scans found zero issues in 68 views. Browser emulation and automated accessibility checks cover only part of the mobile and assistive experience.

## Neon recovery drill

- Took the staging reference at 01:28:48.748 UTC. The new time-limited point-in-time branch was verified at 01:29:30.392 UTC, about 42 seconds later. This interval includes setup and inspection. It excludes application recovery and traffic cutover.
- Before any writes, counts and full-row fingerprints matched for 3 users, 1 book and 1 chapter. Migration history matched. Checks for orphaned stories, chapters, chapter versions and collaborator links found zero.
- On the recovery branch only, exercised a synthetic owner and reader, checkpointed a chapter, advanced the version, rejected a stale write and recovered the original content as version 3. Rechecked the parent and found the same fingerprints and counts. The branch was scheduled to expire at 05:28:48 UTC.
- The observed staging history window was six hours. The drill did not establish production retention, offsite recovery, application rollback or end-to-end recovery time.

## Phase 13B manuscript recovery follow-up

On 20 December 2026 UTC, isolated Chrome and phone-sized WebKit profiles ran the client sync engine, IndexedDB and the real push and pull handlers against a temporary copy of Neon staging. The test supplied synthetic account identities and replaced rate limiting. The handlers retained their normal database authorization checks.

- The phone saved an offline revision and closed the tab while the desktop changed the same chapter. Reconnection preserved both texts. Restoring the phone draft reached the desktop and retained the previous cloud text in the undo copy.
- An older offline deletion preserved the newer chapter. A subsequent current deletion propagated. Restoring it under a fresh ID preserved chapter order. Empty profiles loaded the book and named version without the private recovery copies. A second account received no story data and its attempted write returned HTTP 403.
- The pre-incident point was 00:37:12 UTC. The synthetic chapter was damaged at 00:37:30. A separate point-in-time branch matched the prior fingerprint across 13 records, including the eight migrations. A fresh WebKit profile read the restored text and named version. Chrome received its next revision by 00:41:05. The test branches were removed. There was no production cutover.
- The [local PostgreSQL rehearsal](BACKUP.md#local-recovery-rehearsal) passed with a generated archive and an empty restore target. The local object store substitute does not verify a scheduled upload, retention or retrieval from R2.
- Chrome and WebKit recovered an interrupted save and restored a JSON backup into a clean profile. WebKit's simulated offline switch blocked a service worker navigation. The full notebook test passed with the local origin disconnected instead, including reload and reimport. Physical devices and independent signed-in sessions on the hosted preview still need validation.

## Phase 13C staging backup validation

- On December 20, 2026 the dedicated staging reader had SELECT on all 15 tables and no table writes or administrator membership. PostgreSQL 18.7 connected over verified TLS. Source fingerprints before and after the export matched.
- The manual R2 drill used an encrypted staging export from revision `6d94a44`. The dashboard showed Standard storage with public access disabled. After reloading the object list, the operator downloaded the archive. Its SHA-256 matched the digest recorded before upload.
- The downloaded file restored into a new PostgreSQL cluster with TCP disabled. Each of the 15 tables matched the read-only staging check by row count and content digest. The aggregate fingerprint matched the export, and all eight migration hashes matched the repository.
- The catalog and sync routes created, fetched and revised a synthetic manuscript on the restore. A stale edit returned a conflict, another account saw no manuscript and its write was denied. Deletion produced a sync receipt. Sign-in and rate limiting were simulated. The temporary cluster was removed.
- A synthetic manuscript went through the AWS CLI and a local S3 emulator. Recovery rejected a wrong identity, altered digest and truncated ciphertext. The prior object survived. This is separate from the staging data drill.
- The [staging backup workflow](BACKUP.md) stays in draft until launch. Verify retention, separate recovery key custody, two scheduled uploads with readback and receipt of failure, missed-run and recovery notifications. This drill did not time a hosted service cutover or establish production recovery targets.

## Phase 13D retention and automation

- On December 20, 2026, the staging bucket showed all three [locks and both expiry rules](BACKUP.md#retention-in-staging) enabled after reload. Public access remained disabled. The original v1 archive has no expiry. The console disabled deletion on that archive and both new v2 objects. No deletion was attempted.
- Two fresh staging exports went through the private R2 dashboard. Both downloads matched their independently recorded SHA-256 digests. Each restored into its own disposable PostgreSQL cluster. All 15 table counts and content digests, all eight migration hashes and the catalog, revision, authorization, conflict and deletion receipt checks passed with test identities.
- The draft workflow selects the retention tier from the event, checks the complete encrypted readback and separates the daily signal from the half-hourly signal. An isolated AWS CLI rehearsal and local HTTP receiver tested the transport paths. These tests do not demonstrate a scheduled GitHub run, a real S3 credential or delivery to an inbox.
- At activation, verify the protected environment, both monitor routes, two consecutive scheduled uploads, the daily event and a restore from a scheduled object. Observe expiry on the approved prefixes when eligible. Retest recovery with the separately held offline key.

## Phase 13E account and provider recovery

- An owner-only second storage location returned the same encrypted staging archive and portable recovery scripts as the local checksum record. A new isolated PostgreSQL cluster restored all 15 tables and migration hashes from the downloaded ZIP with the original identity. The portable kit includes no database connection string or raw identity.
- The synthetic rehearsal now exercises the passphrase-protected identity in a clean directory and rejects an incorrect passphrase and changed digest. Record the actual independent key recovery privately, without publishing administrator or storage details.
- The API returns a retryable error if it cannot verify a cloud session. Sync requests have a time limit. Account-bound workspaces check the account and book on push, pull and deletion acknowledgements. Local tests cover retries and retention of edits. Deploy the compatible API before serving updated clients.
- Still required for launch are a separate offline recovery copy, tested backup sign-in methods, a timed hosted recovery with identity and deployment configuration, an authorized cutover rehearsal and a rollback test.

## Required evidence before launch

Record each result with the exact commit, environment, time, tester and redacted evidence. Keep this decision on hold until the release owner reviews every row.

| Open check | Acceptance evidence |
| --- | --- |
| Staging and CI | [Staging configuration](STAGING.md) passes on an isolated immutable preview. Review CI, visual comparisons, CodeQL, error monitoring and privacy checks on that SHA. Vercel project access was unavailable during this run. |
| Registration | Register a fresh Clerk development identity, verify it, reach the desk, write a sentence, reload, expire the session and sign back in. Confirm one account and one welcome in the test sink. Verify cross-account isolation in a shared browser profile. |
| Test payments | Follow [Stripe test instructions](https://docs.stripe.com/testing). Check monthly and annual totals, successful payment, decline and cancellation. Confirm the correct plan after webhook replay, portal return and downgrade. Keep the payment receipt and delivery IDs private. |
| Sync and AI | Run `npm run release:live` as described in the staging guide. Confirm offline edits reconnect on two devices, conflicting text remains recoverable, collaborator read and revoke work, and all three manuscript downloads open. Check real AI replies, quotas, cancellation and provider failure without replacing the author's text. |
| Mobile and accessibility | On iPhone, iPad and Android, exercise native keyboards, composition, dictation, selection, rotation, safe areas and offline resume. Test the full signup, writing, recovery and checkout paths with VoiceOver and TalkBack, a hardware keyboard, zoom, reduced motion and both themes. |
| Operations | Repeat the [offsite drill](BACKUP.md) from a scheduled object. Check real sign-in on a private recovery deployment and rehearse the previous build. Record the last recoverable write, elapsed service recovery time, production retention and a tested rollback path. |
