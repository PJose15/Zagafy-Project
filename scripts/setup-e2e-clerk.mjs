#!/usr/bin/env node
/**
 * S6-M3 — one-command E2E Clerk setup.
 *
 * Given the DEVELOPMENT-instance Clerk keys, this script:
 *   1. Creates (or reuses) the dedicated E2E test user via the Clerk Backend
 *      API — `e2e+clerk_test@zagafy.com` with a freshly generated password
 *      (`+clerk_test` addresses are Clerk test identifiers; no email is sent).
 *   2. Sets the four GitHub repo secrets the CI e2e job consumes
 *      (E2E_CLERK_PUBLISHABLE_KEY / E2E_CLERK_SECRET_KEY /
 *       E2E_CLERK_USER_EMAIL / E2E_CLERK_USER_PASSWORD) via `gh secret set`,
 *      passing values over stdin so they never hit shell history or argv.
 *
 * Run from the repo root with E2E_SETUP_PK and E2E_SETUP_SK supplied by
 * a secret manager or hidden terminal prompts. See docs/E2E.md.
 *
 * Keys live at https://dashboard.clerk.com → Zagafy app → make sure the
 * DEVELOPMENT instance is selected → Configure → API Keys.
 */

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const TEST_EMAIL = 'e2e+clerk_test@zagafy.com';
const CLERK_API = 'https://api.clerk.com/v1';

function fail(msg) {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
}

if (process.argv.length !== 2) fail('Do not pass keys on the command line. See docs/E2E.md.');
const pk = process.env.E2E_SETUP_PK || '';
const sk = process.env.E2E_SETUP_SK || '';
delete process.env.E2E_SETUP_PK;
delete process.env.E2E_SETUP_SK;
if (!/^pk_test_[A-Za-z0-9_=-]+$/.test(pk) || !/^sk_test_[A-Za-z0-9_-]+$/.test(sk)) {
  fail('Only development E2E_SETUP_PK and E2E_SETUP_SK are allowed. See docs/E2E.md.');
}

async function clerk(path, init = {}) {
  const res = await fetch(`${CLERK_API}${path}`, {
    ...init,
    redirect: 'error',
    headers: {
      Authorization: `Bearer ${sk}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const body = await res.json().catch(() => null);
  return { res, body };
}

function setSecret(name, value) {
  const r = spawnSync('gh', ['secret', 'set', name], {
    input: value,
    encoding: 'utf8',
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  if (r.status !== 0) fail(`gh secret set ${name} failed (is gh authenticated and are you in the repo?)`);
  console.log(`✓ secret ${name} set`);
}

const password = randomBytes(24).toString('base64url'); // 32 chars, high entropy

// 1. Find or create the test user.
console.log(`→ Ensuring test user ${TEST_EMAIL} exists on the development instance…`);
const { res: findRes, body: found } = await clerk(
  `/users?email_address=${encodeURIComponent(TEST_EMAIL)}`,
);
if (!findRes.ok) fail(`Clerk API lookup failed (${findRes.status})`);

if (!Array.isArray(found) || found.length > 1) fail('Unexpected lookup result. Verify the test account.');
if (found.length === 1) {
  if (!found[0].email_addresses?.some(({ email_address }) => email_address === TEST_EMAIL)) {
    fail('Unexpected account. Refusing password rotation.');
  }
  const userId = found[0].id;
  console.log('→ Rotating the test user password…');
  const { res: patchRes } = await clerk(`/users/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify({ password, skip_password_checks: true }),
  });
  if (!patchRes.ok) fail(`Password rotation failed (${patchRes.status})`);
  console.log('✓ password rotated');
} else {
  const { res: createRes } = await clerk('/users', {
    method: 'POST',
    body: JSON.stringify({
      email_address: [TEST_EMAIL],
      password,
      first_name: 'E2E',
      last_name: 'Test',
      skip_password_checks: true,
    }),
  });
  if (!createRes.ok) fail(`User creation failed (${createRes.status})`);
  console.log('✓ test user created');
}

// 2. Set the four repo secrets.
console.log('→ Setting GitHub repo secrets…');
setSecret('E2E_CLERK_PUBLISHABLE_KEY', pk);
setSecret('E2E_CLERK_SECRET_KEY', sk);
setSecret('E2E_CLERK_USER_EMAIL', TEST_EMAIL);
setSecret('E2E_CLERK_USER_PASSWORD', password);

console.log(
  '\n✓ Done. The next eligible owner pull request\'s e2e job will boot with Clerk auth enabled\n' +
  '  and sign in as the test user. (The generated password lives only in the\n' +
  '  GitHub secret — rerun this script any time to rotate it.)',
);
