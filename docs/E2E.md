# E2E — Authenticated Flows (S6-M3)

The Playwright suite runs in two modes:

1. **Keyless (default)** — no Clerk env vars → the app boots with auth disabled
   and the specs exercise the unauthenticated app. Forks, bots and PR events
   from other contributors use this mode.
2. **Authenticated** — Clerk development-instance keys + a dedicated test user
   are configured → `e2e/global-setup.ts` mints a Clerk Testing Token
   (bypasses bot protection) and `e2e/helpers/auth.ts#gotoApp()` signs in
   through the real `<SignIn />` form before each flow. This exercises the
   sign-in, export-with-auth, billing, and collaboration paths that previously
   self-skipped in CI.

## One-time setup

Check the repository and account with `gh repo view` and `gh auth status` first.
Only use this helper in a trusted checkout where all writers are trusted with
development credentials. Repository secrets can be referenced by other workflows.
Keep the instance separate from real authors and production.

1. In [Clerk](https://dashboard.clerk.com), open the Zagafy application with
   the **Development** instance selected (never use production keys for E2E),
   then Configure → **API Keys**: copy the **Publishable key** (`pk_test_…`)
   and **Secret key** (`sk_test_…`).
2. From the repo root, in your own terminal:

   ```bash
   bash -c '
     set -e
     read -rsp "Development publishable key: " E2E_SETUP_PK
     echo
     read -rsp "Development secret key: " E2E_SETUP_SK
     echo
     export E2E_SETUP_PK E2E_SETUP_SK
     exec node scripts/setup-e2e-clerk.mjs
   '
   ```

   The script creates (or reuses) the `e2e+clerk_test@zagafy.com` test user
   via the Clerk Backend API with a freshly generated password, and sets all
   four repo secrets (`E2E_CLERK_PUBLISHABLE_KEY`, `E2E_CLERK_SECRET_KEY`,
   `E2E_CLERK_USER_EMAIL`, `E2E_CLERK_USER_PASSWORD`) via `gh secret set`,
   piping values over stdin. It refuses `pk_live_`/`sk_live_` keys. Rerun it
   any time to rotate the test user's password.

In this personal repository, the PR must come from the same repository,
be authored by the owner and have a run initiated by the owner. The CI job
passes the test credentials only to the Playwright step for those runs.
Before adding writers, move test secrets to a protected environment and
review the exact commit before granting it access.

## Running authenticated E2E locally

```bash
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_... \
CLERK_SECRET_KEY=sk_test_... \
E2E_CLERK_USER_EMAIL=e2e+clerk_test@zagafy.com \
E2E_CLERK_USER_PASSWORD=... \
npx playwright test --grep-invert "Visual regression"
```

Without those vars, `npm run test:e2e` runs keyless exactly as before.

## How the pieces fit

| Piece | Role |
|---|---|
| `e2e/global-setup.ts` | Calls `clerkSetup()` (Testing Token) when keys are present; no-op otherwise |
| `e2e/helpers/auth.ts` | `gotoApp(page, path)` — navigates, signs in when redirected to `/sign-in`, or skips with instructions when auth is on but credentials are missing |
| Spec files | All auth-gated flows start with `await gotoApp(page, …)` instead of a hardcoded skip |
| `ci.yml` e2e job | Maps the `E2E_CLERK_*` secrets into the Playwright process (empty → keyless mode) |

Visual regression specs run in CI with the committed Linux screenshots.

## Visual regression baselines

`e2e/visual-regression.spec.ts` compares five pages (writing desk, manuscript,
flow, genesis, settings) against committed screenshots in
`e2e/visual-regression.spec.ts-snapshots/` with a 0.1% pixel-diff tolerance
(`maxDiffPixelRatio` in `playwright.config.ts`).

Playwright snapshots are **platform-specific** — baselines generated on
Windows/macOS will not match the linux CI runners. Baselines are therefore
generated on linux by the manual `visual-baselines.yml` workflow:

```bash
gh workflow run visual-baselines.yml
```

Use `--ref my-branch` to target a feature branch. The read-only generation job
runs the visual spec with `--update-snapshots` and uploads the artifact. A
separate job copies only the five expected Linux PNGs at the dispatched commit
and pushes without force. If the branch moved, review the changes and run again.
Review the images in the PR before merging. When adding a page, update the
publisher's list of accepted image names too.
