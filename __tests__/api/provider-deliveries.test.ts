// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { Webhook } from 'svix';
import Stripe from 'stripe';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/db/schema';
import { POST as register } from '@/app/api/webhooks/clerk/route';
import { POST as billing } from '@/app/api/webhooks/stripe/route';
import { isStripeConfigured, stripe } from '@/lib/stripe';

const sendEmail = vi.hoisted(() => vi.fn());
vi.mock('@/lib/email', () => ({ sendEmail }));
const pg = new PGlite();
const database = drizzle(pg, { schema });
vi.mock('@/db/client', () => ({ db: () => database, isDatabaseConfigured: () => true }));
const svixKey = 'whsec_' + randomBytes(32).toString('base64');
const stripeKey = 'whsec_' + randomBytes(32).toString('hex');
beforeAll(async () => {
  vi.stubEnv('ZAGAFY_STAGING', 'true');
  vi.stubEnv('CLERK_WEBHOOK_SECRET', svixKey);
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', stripeKey);
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fixture');
  vi.stubEnv('STRIPE_PRICE_WRITER_YEARLY', 'price_annual');
  await migrate(database, { migrationsFolder: 'db/migrations' });
}, 30_000);
afterAll(async () => { vi.restoreAllMocks(); vi.unstubAllEnvs(); await pg.close(); });

function delivery(type: string, first: string) {
  const id = 'msg_' + type;
  const now = new Date();
  const body = JSON.stringify({ type, data: {
    id: 'user_fixture', first_name: first, primary_email_address_id: 'em_test',
    email_addresses: [{ id: 'em_test', email_address: 'author@example.test' }],
  } });
  return new NextRequest('http://localhost/api/webhooks/clerk', { body, method: 'POST', headers: {
    'svix-id': id, 'svix-timestamp': String(Math.floor(now.getTime()/1000)),
    'svix-signature': new Webhook(svixKey).sign(id, now, body),
  } });
}
function payment(livemode = false) {
  const payload = JSON.stringify({ id: 'evt_fixture', type: 'checkout.session.completed', livemode,
    data: { object: { mode: 'subscription', subscription: 'sub_fixture', customer: 'cus_fixture' } } });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: stripeKey });
  return new NextRequest('http://localhost/api/webhooks/stripe', {
    method: 'POST', body: payload, headers: { 'stripe-signature': signature },
  });
}

it('provisions once, preserves the latest profile, and reconciles a signed test payment once', async () => {
  const bad = delivery('user.created', 'Mara');
  bad.headers.set('svix-signature', 'invalid');
  expect((await register(bad)).status).toBe(401);
  expect((await database.select().from(schema.users))).toHaveLength(0);
  expect((await register(delivery('user.created', 'Mara'))).status).toBe(200);
  expect((await register(delivery('user.updated', 'Ana'))).status).toBe(200);
  expect((await register(delivery('user.created', 'Mara'))).status).toBe(200);
  expect(sendEmail).toHaveBeenCalledTimes(1);
  expect(await database.select().from(schema.users)).toMatchObject([{ name: 'Ana', plan: 'free' }]);

  await pg.exec("UPDATE users SET stripe_customer_id='cus_fixture' WHERE id='user_fixture'");
  const list = vi.spyOn(stripe().subscriptions, 'list').mockResolvedValue({
    data: [{ status: 'active', items: { data: [{ price: { id: 'price_annual' } }], has_more: false } }],
    has_more: false,
  } as unknown as Stripe.Response<Stripe.ApiList<Stripe.Subscription>>);
  expect((await billing(payment(true))).status).toBe(403);
  expect(list).not.toHaveBeenCalled();
  expect((await billing(payment())).status).toBe(200);
  expect((await billing(payment())).status).toBe(200);
  expect(list).toHaveBeenCalledTimes(1);
  expect(sendEmail).toHaveBeenCalledTimes(2);
  expect(await database.select().from(schema.users)).toMatchObject([{ plan: 'writer' }]);
  expect(await database.select().from(schema.stripeEvents)).toHaveLength(1);
});

it('blocks a production key in a staging environment even after client initialization', () => {
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_fixture');
  try {
    expect(isStripeConfigured()).toBe(false);
    expect(() => stripe()).toThrow();
  } finally { vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fixture'); }
});
