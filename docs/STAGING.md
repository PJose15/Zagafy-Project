# Isolated staging for Zagafy

Use a dedicated HTTPS **preview deployment** pinned to the exact candidate commit. Check the preview in the authorized Vercel team. A branch alias can move during a test. The previously documented staging hostname did not resolve during the December 2026 drill.

## Account and webhook checks

A signed-in desk requests account setup when the workspace belongs to that author. If Clerk delivery is late, the server can create a Free account from the verified primary address. Confirm the billing endpoint returns Free, then verify the corresponding event in the Clerk dashboard. A working desk alone cannot prove webhook delivery.

Keep the preview protected. An authentication page or HTTP 401 from the deployment platform means the event did not reach Zagafy. Verify signed delivery in the provider dashboard and the resulting database change. Stripe SDK fixtures exercise signature verification and reconciliation locally. Only count a sandbox payment after matching the Checkout result, provider event and plan on the same staging account.

A temporary Stripe sandbox can validate real API requests and CLI-forwarded webhooks against local handlers. Keep its credentials private and separate from the hosted preview. Confirm the sandbox, price, currency, customer and subscription on Stripe. Check that renewal cancellation preserves access until the period ends, final cancellation releases access, and a new checkout can start without a second customer. Separately verify direct provider delivery to the deployed endpoint before launch.

Configure the Stripe destination for `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid` and `invoice.payment_failed`. Each handled event checks the customer's current Stripe subscriptions against the configured prices. Test a paid invoice arriving before checkout completion and a delayed event after cancellation.

## Environment

Keep all secrets in deployment settings or a protected runner. Never add secrets, webhook payloads, trace files, email addresses or model outputs to an issue or release record.

| Location | Configuration |
| --- | --- |
| Preview | Set `ZAGAFY_STAGING=true`, `NEXT_PUBLIC_DEPLOYMENT_MODE=saas`, a unique `HEALTH_TOKEN` and `APP_URL` to the isolated HTTPS origin. Confirm `VERCEL_ENV=preview` and the deployed `VERCEL_GIT_COMMIT_SHA`. Use a dedicated Redis instance with both Upstash variables. |
| Database | Use the staging endpoint and database `zagafy_staging`. Verify the project, branch, history window and migration ledger independently. A database name alone cannot prove isolation. Use synthetic data only. Never copy a production branch into the test environment. |
| Clerk | Configure a development instance and both test keys. Point a separate signed webhook at `/api/webhooks/clerk` and set `CLERK_WEBHOOK_SECRET`. Set up two distinct [Clerk test addresses](https://clerk.com/docs/guides/development/testing/test-emails-and-phones) ending in `+clerk_test` before the @. Give the owner a paid test subscription and leave the second account free. |
| Stripe | Use a test-only secret (`sk_test_`, restricted `rk_test_` or temporary `rkcs_test_`), a dedicated webhook at `/api/webhooks/stripe`, its signing secret and six test price IDs for Writer, Author and Studio, monthly and yearly. Check that redirects return to the same preview. Confirm the test services can deliver signed webhooks under deployment protection. |
| AI and mail | Use bounded staging Gemini and Anthropic credentials. Staging disables Zagafy transactional email even when a mail key is available. Keep telemetry separate. |
| Runner | Set `BASE_URL`, `STAGING_ISOLATED=true` only after confirming isolation, `STAGING_EXPECTED_SHA` to a full commit hash, the same `HEALTH_TOKEN`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` and the two pairs `E2E_CLERK_USER_EMAIL` / `E2E_CLERK_USER_PASSWORD` and `E2E_OTHER_CLERK_USER_EMAIL` / `E2E_OTHER_CLERK_USER_PASSWORD`. For a protected preview, a scoped Vercel automation credential may be provided as `VERCEL_AUTOMATION_BYPASS_SECRET`. |

## Run in order

1. Run `npm run release:staging`. This read-only check rejects absent credentials, redirects, mismatched commits and an unready token-protected `/api/health/readiness` response. It checks selected database columns and configuration presence, then requires a successful read-only Redis PING. The public health endpoint only reports recent activity from the current worker. When `checked` is false there is no fresh evidence of connectivity. Review price amounts, provider modes, identities and migration hashes independently.
2. Run the registration and Stripe journeys in the [launch record](LAUNCH_VALIDATION.md). Confirm the owner now has the right entitlement.
3. Install Chromium with `npx playwright install chromium`. When authorized to consume live staging AI quota and write a disposable book, run `STAGING_RUN_LIVE=true npm run release:live`. It rechecks the deployment, signs in to three clean contexts, compares account IDs and plans, uploads one generated story with a chapter, reads it in a second context, checks denial to the free account, removes that story and verifies its deletion receipt. It then requests one micro-prompt and one transcript polish with fixed fictional text. It does not submit payment details or register new users.
4. On an interrupted run, check the dedicated owner's library for an unfinished **Release drill** fixture. Confirm the generated ID and owner before any cleanup. Do not remove books by prefix. Complete the physical device, accessibility, recovery and rollback checks. Capture the exact SHA and provider-side evidence in the private release record.

A green preflight is only permission to begin testing. Any missing evidence keeps promotion on hold.

## Protected Folio callbacks

The [standalone receiver](../ops/folio-webhooks) is a separate Vercel project with no app, database or Stripe API credentials. Only its two webhook routes accept signed POSTs. The destination is fixed to the protected Folio branch. Check the alias and commit before each drill. A newer branch deployment changes the destination.

- In the receiver project, set the development Clerk instance ID in `CLERK_INSTANCE_ID` and its dedicated signing secret in `CLERK_WEBHOOK_SECRET`. Use a separate test-mode `STRIPE_WEBHOOK_SECRET` for Stripe. Store each signing secret on both the receiver's stable deployment and the app's Folio Preview branch. Redeploy both after changing values.
- On Zagafy, configure [Trusted Sources](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/trusted-sources) for the receiver's stable deployment to Preview only. Remove the default matching pairs before saving. Vercel grants access at environment level. Only reviewed code should deploy to the receiver. Never put a project-wide access token in a callback URL.
- Point the development Clerk destination at `/api/webhooks/clerk` on the receiver. Subscribe to `user.created`, `user.updated` and `user.deleted`. Point the test Stripe destination at `/api/webhooks/stripe` on the receiver and select the six events above. The receiver verifies signatures before requesting a short-lived identity. Zagafy verifies them again and applies its usual reconciliation.
- Confirm unsigned requests return 401 and unrelated routes return 404. Check 204 from the receiver, 200 from the matching app handler and the database result on one generated test account. An ignored invoice or a duplicate is a delivery acknowledgement only. Verify entitlement separately. Recheck anonymous access to the preview after any trust change.
- Run `npm ci --ignore-scripts` inside `ops/folio-webhooks` to install the receiver independently. Run `npx vitest run __tests__/api/staging-webhooks.test.ts` at the repository root to exercise both handlers with signed fixtures. Inspect the standalone project and team before deploying that subdirectory. Keep its credentials separate from the app.
- To retire the receiver, disable the two staging destinations, remove only this receiver's trusted-source rule, then retire its dedicated secrets. Leave the app's self-access, production configuration and preview authentication intact.
