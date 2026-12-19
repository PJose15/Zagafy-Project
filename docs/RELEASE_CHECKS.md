# Zagafy release checks

Keep the change in a draft pull request until the checks below have a recorded result for the candidate commit. Use disposable books and test identities. An exported JSON backup contains the author's writing and may contain personal details.

See the [Phase 13 release decision](LAUNCH_VALIDATION.md) for verified evidence and open checks. Use the [isolated staging instructions](STAGING.md) for hosted services.

## Build and test

Use Node 22 as in GitHub Actions. Start from a clean checkout without provider keys or an existing local environment file. Use the repository's usual install command to resolve platform-specific optional packages.

```sh
npm install --no-fund --no-audit
npx playwright install chromium
# Local-only rehearsal. Never use embed mode on the hosted SaaS deployment.
export NEXT_PUBLIC_DEPLOYMENT_MODE=embed
npm run release:check
npm run start -- --hostname 127.0.0.1 --port 3000
```

The release check runs ESLint with zero warnings allowed, TypeScript, Vitest, an audit of production and development dependencies at moderate severity and a production build. A successful audit applies to the tested dependency tree at the time of the check. Review changes to the [dependency overrides](DEPENDENCIES.md) separately.

Leave the server running. In a second terminal run the page scan from the project root.

```sh
npm run release:pages
```

The scan visits each page discovered under `app` with a sample book. It checks a 1360 px Bindery desktop and a 375 px Lamplight phone layout for page errors, unexpected redirects, horizontal overflow, internal page links with no matching route and axe violations. It uses an isolated browser context for each viewport. Set `PORT` for a different local port or `PLAYWRIGHT_CHANNEL=chrome` to use installed Chrome. Add concrete test paths to the scanner when adding dynamic route segments.

Stop the local server before running the standard browser suite so Playwright can start its own. The pixel baselines use Linux Chromium. Run the matching GitHub Actions job on the candidate commit and review any image changes.

```sh
npx playwright test --workers=1 --grep-invert "Visual regression"
```

Check the job summary for skips, retries and errors. Compare Next.js's first-load JavaScript per route against the last accepted build using the same environment. Check the first open of a lazy-loaded feature as well as repeat visits. Test the tour from Tools and from Settings.

## Before promotion

| Check | Evidence to record |
| --- | --- |
| Author workflows | Run the [roadmap walkthroughs](FOLIO_ROADMAP.md) in English and Spanish. Include a long book, a first visit, import, cross-chapter replace, a backup restore into a different book, offline reload, two tabs and a publishing export. Reopen files independently. |
| Accessibility | Use keyboard only, VoiceOver with Safari and NVDA with a Windows browser. Check the editor, dialogs, status announcements, focus return, 200% zoom and both themes. Record the device, browser and any blocked action. See [accessibility](ACCESSIBILITY.md). |
| Mobile writing | On physical iOS and Android devices and a tablet, open a reference with text selected, rotate, edit a field and return. Check that the caret, native keyboard, formatting, scrolling, composition and undo still work. |
| Accounts and books | In isolated staging, use [Clerk test accounts](E2E.md). Check registration, session expiry and sign-out. Verify cloud sync, cross-device recovery, invitation acceptance, read-only access and revocation. Confirm that a second account cannot access the first account's private book. |
| Purchases and AI | In Stripe test mode verify the chosen billing period, checkout, portal return, webhook delivery and replay, cancellation and entitlements. Exercise configured AI providers with synthetic text. Check denied access, quota limits, cancellation and provider timeouts. |
| Privacy and monitoring | Build with the staging Sentry integration enabled. Confirm source maps and a sanitized test error. With test analytics, check denied and revoked consent, blocked storage, Do Not Track and a second tab. Check that manuscript text and personal details are absent from telemetry. |
| Recovery and release | Review CI, CodeQL and the preview for the same commit. Record the previous working deployment and database migration status. Follow the [runbook](RUNBOOK.md) and [backup procedure](BACKUP.md). Rehearse rollback and recovery in staging before approving production. |

Automated browser checks without provider credentials exercise local storage, fallbacks and simulated services. Mark any unexecuted checks as pending. Record the commit, environment, results, links to evidence and any remaining risk in the release decision.
