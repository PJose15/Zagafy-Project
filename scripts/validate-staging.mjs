import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { stagingPreflight } from './staging-preflight.mjs';

function check(condition, step) {
  if (!condition) throw new Error(step);
}

// The adapter returns only JSON envelopes, never cookies or authorization headers.
// Only the generated story is removed. No existing book is selected by title.
export async function validateServices(owner, secondDevice, other) {
  const accounts = await Promise.all([owner, secondDevice, other].map(api => api('/api/stories')));
  const [a, b, c] = accounts.map(r => r.data?.me);
  check(accounts.every(r => r.ok) && a && c && a === b && a !== c, 'Account isolation');
  const plan = await owner('/api/billing/status');
  const free = await other('/api/billing/status');
  check(plan.ok && ['writer', 'author', 'studio'].includes(plan.data?.plan) &&
    free.ok && free.data?.plan === 'free', 'Account provisioning and plans');

  const storyId = randomUUID();
  const chapterId = randomUUID();
  const content = 'La luz volvió al puerto. Nadie vio entrar el barco.';
  const delta = (entityType, entityId, payload) => ({ entityType, entityId, payload, op: 'upsert', timestamp: Date.now() });
  const title = 'Release drill ' + storyId;
  const pull = '/api/sync/pull?storyId=' + storyId;
  const upload = await owner('/api/sync/push', 'POST', {
    storyId, storyTitle: title, deltas: [
      delta('story', storyId, { title, version: 0, chapters: [{ id: chapterId, title: 'Opening' }] }),
      delta('chapter', chapterId, { title: 'Opening', content, version: 1 }),
    ],
  });
  check(upload.ok, 'Synthetic story creation');
  try {
    check(upload.data?.applied === 2, 'Chapter upload');
    const remote = await secondDevice(pull);
    check(remote.ok && remote.data?.accountId === a && remote.data.storyId === storyId &&
      remote.data.chapters.some(ch => ch.id === chapterId && ch.content === content), 'Second-device pull');
    const denied = await other(pull);
    check(denied.status === 403 && !denied.ok && !denied.data, 'Unshared book');
  } finally {
    const removed = await owner('/api/stories', 'DELETE', { storyId });
    check(removed.ok && removed.data?.deleted === true && removed.data.accountId === a, 'Fixture cleanup');
  }
  const receipt = await secondDevice(pull);
  check(receipt.ok && receipt.data?.storyDeletedAt && !receipt.data.story && receipt.data.chapters?.length === 0, 'Deletion receipt');

  const reply = await owner('/api/micro-prompt', 'POST', { recentText: content, genre: 'Mystery' });
  check(reply.ok && !reply.data?.degraded && reply.data?.prompt?.trim(), 'Gemini');
  const polish = await owner('/api/polish', 'POST', { transcript: 'Um, the lighthouse went dark just before dawn.' });
  check(polish.ok && polish.data?.polishedText?.trim(), 'Anthropic');
}

async function run() {
  const env = process.env;
  check(env.STAGING_RUN_LIVE === 'true', 'Live opt-in');
  const expected = await stagingPreflight(env);
  const origin = new URL(env.BASE_URL).origin;
  const { chromium } = await import('@playwright/test');
  const { clerkSetup, setupClerkTestingToken, clerk } = await import('@clerk/testing/playwright');
  await clerkSetup({ dotenv: false, publishableKey: env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, secretKey: env.CLERK_SECRET_KEY });
  const browser = await chromium.launch();
  try {
    async function signIn(prefix) {
      const context = await browser.newContext({ serviceWorkers: 'block' });
      const page = await context.newPage();
      await setupClerkTestingToken({ page });
      // Restrict the Vercel credential to this exact origin, including on redirects.
      if (env.VERCEL_AUTOMATION_BYPASS_SECRET) {
        await page.route(origin + '/**', async route => {
          const headers = { ...route.request().headers(), 'x-vercel-protection-bypass': env.VERCEL_AUTOMATION_BYPASS_SECRET };
          const response = await route.fetch({ headers, maxRedirects: 0 });
          await route.fulfill({ response });
        });
      }
      await page.goto(origin + '/welcome');
      check(new URL(page.url()).origin === origin, 'Unexpected redirect');
      await clerk.loaded({ page });
      check(await page.evaluate(key => window.Clerk.publishableKey === key, env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY), 'Clerk instance');
      await clerk.signIn({ page, signInParams: {
        strategy: 'password', identifier: env[prefix + '_EMAIL'], password: env[prefix + '_PASSWORD'],
      } });
      await page.goto(origin + '/welcome');
      check(new URL(page.url()).origin === origin, 'Sign-in origin');
      await clerk.loaded({ page });
      const account = await page.evaluate(() => window.Clerk.user?.id);
      check(account, 'Clerk session');
      return (path, method = 'GET', body) => page.evaluate(async args => {
        if (location.origin !== args.origin) throw new Error('Unexpected origin');
        const response = await fetch(args.path, {
          method: args.method, body: JSON.stringify(args.body), cache: 'no-store', redirect: 'error',
          signal: AbortSignal.timeout(45_000),
          headers: { 'Content-Type': 'application/json', 'x-zagafy-account': args.account },
        });
        const json = await response.json();
        return { status: response.status, ok: response.ok && json.ok === true, data: json.data };
      }, { origin, path, method, body, account });
    }
    const owner = await signIn('E2E_CLERK_USER');
    const secondDevice = await signIn('E2E_CLERK_USER');
    const other = await signIn('E2E_OTHER_CLERK_USER');
    await stagingPreflight(env);
    await validateServices(owner, secondDevice, other);
    console.log(`Staging sign-in, plans, sync, isolation, cleanup and two AI responses passed on ${expected.commit}.`);
  } finally { await browser.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Never print upstream errors, browser traces, user records or model output.
  run().catch(() => {
    console.error('Live staging verification incomplete. Check opt-in, preflight, dedicated accounts, fixture cleanup and provider dashboards.');
    process.exitCode = 1;
  });
}
