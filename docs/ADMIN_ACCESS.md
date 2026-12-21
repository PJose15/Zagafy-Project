# Administrator access and recovery

Use this before launch, after a role or device change, and at each quarterly review. Keep the completed review outside the repository. Never attach a QR code, secret, one-time code, recovery link, account export or screenshot of enrollment to an issue.

## Enroll one account at a time

1. On a trusted device, keep a known-good session open. Confirm the account, workspace, administrator role, linked sign-in providers and recovery address. Start with the mailbox and source control. Check whether a linked sign-in is the only way into another service.
2. Add a provider-supported second factor. Prefer a security key where supported. Set up an authenticator on a device the administrator controls when required. Enter codes only on the provider site.
3. Store the current recovery codes offline when offered. Where possible, register a second physical key stored elsewhere. Keep the password, codes and backup device apart. Multiple passkeys synchronized through one account may fail together.
4. Keep the first session open. Use a fresh browser profile on a trusted second device to sign in with the normal method and verify the correct role using a read-only screen. Repeat using a different, independently held method. If using a one-time recovery code, mark it used. Keep the current set secure. Avoid replacing a complete set during a routine drill.
5. Confirm that a lost phone, lost computer or unavailable mailbox would still leave a working path. Stop on an unexpected identity, recovery reset or missing fallback. Keep the original session and use the provider's official support route. No shared owner login or authentication bypass.

## What counts as a pass

| Service | Read-only evidence | Failure to simulate |
| --- | --- | --- |
| [Google](https://myaccount.google.com/security) | Verify recovery contact and [backup method](https://support.google.com/accounts/answer/1187538?hl=en). Confirm access to the private encrypted kit. | Primary phone unavailable |
| [GitHub](https://github.com/settings/security) | Confirm repository administration and [independent recovery](https://docs.github.com/en/authentication/securing-your-account-with-two-factor-authentication-2fa/configuring-two-factor-authentication-recovery-methods). Review collaborators, apps, deploy keys and protected refs. | Primary computer unavailable |
| [Vercel](https://vercel.com/account/settings/authentication) | Verify [two-factor authentication](https://vercel.com/docs/two-factor-authentication), access to the correct team and deployment settings, and a recovery option. | Linked sign-in unavailable |
| [Cloudflare](https://dash.cloudflare.com/profile/authentication) | Verify [multiple factors](https://developers.cloudflare.com/fundamentals/user-profiles/2fa/) and read-only visibility of the private backup bucket and its retention rules. | Primary authenticator unavailable |
| [Neon](https://console.neon.tech/app/settings) | Check the actual sign-in route and its MFA challenge. Confirm the expected organization, project role and branch list. | Linked sign-in unavailable |
| [Clerk](https://dashboard.clerk.com/) | Check the administrator's personal Security tab and workspace role. Author sign-in settings are a separate control. | Primary factor unavailable |
| [Healthchecks](https://healthchecks.io/accounts/profile/) | Check [device options](https://healthchecks.io/faq/), project membership and check history without sending pings. | Mailbox unavailable. A second factor alone cannot replace an email sign-in. |

Include any independent domain registrar, password manager, AI provider or observability administrator before relying on that service. Verify linked and direct sign-ins separately. If a route requires an unavailable provider, record it as blocked even when a cached session works.

Record date, reviewer, workspace, role, normal sign-in result, independent method type, simulated loss, result and next review. Use **observed**, **tested**, or **blocked**. A settings screen alone only counts as observed. Never record the actual codes here.

## Emergency procedure

- **Lost device.** Use a separate trusted device and the independent factor. Secure the mailbox and source control first. If compromise is suspected, contain it immediately, preserve audit evidence, revoke compromised sessions, replace exposed credentials and verify dependent services. Maintain a known-good route throughout.
- **Provider outage.** Preserve local edits. Use the [outage runbook](RUNBOOK.md#loss-of-a-device-or-service) and [independent recovery kit](BACKUP.md#recover-without-the-original-computer). Test restoration into an empty, isolated database. Data recovery does not restore account ownership. Never route live traffic as a drill.
- **Owner unavailable.** A single owner remains a dependency. Identify an authorized custodian and agree on scope, expiry and verification before granting anything. Use a separately named, MFA-protected identity with the narrowest sufficient role where supported. Never share the owner's login. Without a pre-authorized route, escalate through verified provider support and record the access gap.
- **After access returns.** Review roles, tokens, redirects and automation since the last trusted access. Remove temporary grants, reconcile writes, verify a fresh backup and confirm monitoring before closing the incident.

## Repository safeguards

Workflow tests check pinned action revisions, discarded checkout credentials, the manual image publisher and backup job isolation. [GitHub's secure-use guidance](https://docs.github.com/en/actions/reference/security/secure-use) explains the permission model. A modified workflow can change its own checks. Before launch, review branch rules, prohibit force pushes and deletions on the release branch, and require the tested checks. Verify an independent recovery path before imposing an approval rule that could lock out a sole maintainer.

Keep backup credentials in the dedicated environment restricted to the default branch. Review [activation steps](BACKUP.md#configure-before-launch) separately. Never add an interactive approval to an unattended scheduled backup unless another verified backup path covers the delay.
