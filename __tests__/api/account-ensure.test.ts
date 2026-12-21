// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { NextRequest } from 'next/server';
import { Webhook } from 'svix';
import * as schema from '@/db/schema';
import { POST } from '@/app/api/account/ensure/route';
import { POST as webhook } from '@/app/api/webhooks/clerk/route';

const { profile, session, mail, limit } = vi.hoisted(() => ({
  profile: vi.fn(), session: vi.fn(), mail: vi.fn(), limit: vi.fn(),
}));
vi.mock('@clerk/nextjs/server', () => ({ currentUser: profile }));
vi.mock('@/lib/auth', () => ({ requireCloudUser: session, isAuthError: (r: unknown) => r instanceof Response }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: limit }));
vi.mock('@/lib/email', () => ({ sendEmail: mail }));
let database: PgliteDatabase<typeof schema>;
vi.mock('@/db/client', () => ({ db: () => database, isDatabaseConfigured: () => true }));
let pg: PGlite;
const email = 'author@example.test';
const user = {
  id: 'user_qa', firstName: 'Ada', primaryEmailAddressId: 'main',
  emailAddresses: [{ id: 'other', emailAddress: 'wrong@example.test' },
    { id: 'main', emailAddress: email, verification: { status: 'verified' } }],
};
function setup(id = user.id) {
  return POST(new NextRequest('https://qa.invalid/api/account/ensure', {
    method: 'POST', headers: id ? { 'x-zagafy-account': id } : {},
    body: JSON.stringify({ plan: 'studio', email: 'wrong@example.test' }),
  }));
}
async function accounts() {
  return (await pg.query('SELECT id, name, email, plan, stripe_customer_id FROM users')).rows;
}
beforeAll(async () => {
  pg = new PGlite();
  database = drizzle(pg, { schema });
  await migrate(database, { migrationsFolder: 'db/migrations' });
}, 30_000);
afterAll(async () => { await pg.close(); });
afterEach(() => { vi.unstubAllEnvs(); });
beforeEach(async () => {
  await pg.exec('TRUNCATE users CASCADE');
  vi.stubEnv('ZAGAFY_STAGING', 'true');
  session.mockReset().mockResolvedValue({ userId: user.id });
  profile.mockReset().mockResolvedValue(user);
  mail.mockReset();
  limit.mockReset().mockResolvedValue(null);
});

it('enforces authentication, workspace identity and throttling before contacting Clerk', async () => {
  session.mockResolvedValueOnce(new Response(null, { status: 401 }));
  expect((await setup()).status).toBe(401);
  expect((await setup('')).status).toBe(403);
  expect((await setup('other')).status).toBe(403);
  limit.mockResolvedValueOnce(new Response(null, { status: 429 }));
  expect((await setup()).status).toBe(429);
  expect(profile).not.toHaveBeenCalled();
  expect(await accounts()).toEqual([]);
});
it('creates only a Free account using the verified primary address and sends no staging mail', async () => {
  const responses = await Promise.all([setup(), setup()]);
  for (const response of responses) expect((await response.json()).data.ready).toBe(true);
  expect(await accounts()).toEqual([{ id: user.id, name: 'Ada', email, plan: 'free', stripe_customer_id: null }]);
  expect(mail).not.toHaveBeenCalled();
});
it('requires an active matching identity with a verified primary email', async () => {
  for (const changes of [{ id: 'other' }, { locked: true }, { banned: true },
    { primaryEmailAddressId: 'other' }, { primaryEmailAddressId: null }]) {
    profile.mockResolvedValueOnce({ ...user, ...changes });
    expect((await setup()).status).toBe(503);
  }
  profile.mockRejectedValueOnce(new Error(email));
  const unavailable = await setup();
  expect(unavailable.status).toBe(503);
  expect(await unavailable.text()).not.toContain(email);
  expect(await accounts()).toEqual([]);
});
it('never transfers a different account with a matching email', async () => {
  await database.insert(schema.users).values({ id: 'different', email, plan: 'studio' });
  const response = await setup();
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain(email);
  expect(await accounts()).toMatchObject([{ id: 'different', plan: 'studio' }]);
});
it('keeps the current profile and subscription across a delayed signed Clerk event and retries', async () => {
  vi.stubEnv('ZAGAFY_STAGING', 'false');
  const secret = 'whsec_' + randomBytes(32).toString('base64');
  vi.stubEnv('CLERK_WEBHOOK_SECRET', secret);
  expect((await setup()).status).toBe(200);
  await pg.exec("UPDATE users SET plan='writer', stripe_customer_id='cus_qa'");
  const now = new Date();
  const payload = JSON.stringify({ type: 'user.created', data: {
    id: user.id, first_name: 'Old', email_addresses: [{ id: 'main', email_address: 'old@example.test' }],
  } });
  const headers = { 'svix-id': 'msg_qa', 'svix-timestamp': String(Math.floor(now.getTime() / 1000)),
    'svix-signature': new Webhook(secret).sign('msg_qa', now, payload) };
  const deliver = (body: string) => webhook(new NextRequest('https://qa.invalid/api/webhooks/clerk', {
    method: 'POST', body, headers,
  }));
  expect((await deliver(payload + ' ')).status).toBe(401);
  expect((await deliver(payload)).status).toBe(200);
  expect((await setup()).status).toBe(200);
  expect(mail).toHaveBeenCalledTimes(1);
  expect(profile).toHaveBeenCalledTimes(1);
  expect(await accounts()).toEqual([{ id: user.id, name: 'Ada', email, plan: 'writer', stripe_customer_id: 'cus_qa' }]);
});
