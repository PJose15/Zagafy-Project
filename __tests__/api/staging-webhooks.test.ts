// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import Stripe from 'stripe';
import { Webhook } from 'svix';
import { PGlite } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/db/schema';
import { receive } from '@/ops/folio-webhooks/receive.js';
import { POST as clerk } from '@/app/api/webhooks/clerk/route';
import { POST as stripe } from '@/app/api/webhooks/stripe/route';

let database: PgliteDatabase<typeof schema>;
let pg: PGlite;
vi.mock('@/db/client', () => ({ db: () => database, isDatabaseConfigured: () => true }));
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn() }));
vi.mock('@/lib/stripe', async () => {
  const { default: SDK } = await import('stripe');
  return { stripe: () => ({
    webhooks: SDK.webhooks,
    subscriptions: { list: async () => ({ has_more: false, data: [
      { status: 'active', items: { has_more: false, data: [{ price: { id: 'price_writer_monthly' } }] } },
    ] }) },
  }) };
});
const signingKey = () => 'whsec_' + randomBytes(32).toString('base64');
const env = {
  VERCEL_ENV: 'production', CLERK_WEBHOOK_SECRET: signingKey(), STRIPE_WEBHOOK_SECRET: signingKey(),
  CLERK_INSTANCE_ID: 'ins_staging',
};
const target = 'https://zagafy-git-codex-folio-writing-desk-pjs-projects-3fa66f1e.vercel.app/api/webhooks/';
const origin = 'https://receiver.example/api/webhooks/';
const identity = async () => 'test-identity';
const created = { type: 'user.created', instance_id: 'ins_staging', data: {
  id: 'user_spec', first_name: 'María', primary_email_address_id: 'em',
  email_addresses: [{ id: 'em', email_address: 'fixture@example.com' }],
} };
const subscription = { type: 'customer.subscription.created', livemode: false, id: 'evt_spec',
  data: { object: { customer: 'cus_spec' } } };

function signed(provider: string, event: object, stale = false) {
  const body = JSON.stringify(event, null, 2) + '\n';
  const time = Math.floor(Date.now() / 1000) - (stale ? 700 : 0);
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8', cookie: 'session=fictional',
    authorization: 'ignored', 'x-forwarded-host': 'example.com', 'x-vercel-trusted-oidc-idp-token': 'untrusted',
  });
  if (provider === 'stripe') {
    headers.set('stripe-signature', Stripe.webhooks.generateTestHeaderString({
      payload: body, secret: env.STRIPE_WEBHOOK_SECRET, timestamp: time,
    }));
  } else {
    headers.set('svix-id', 'msg_test');
    headers.set('svix-timestamp', String(time));
    headers.set('svix-signature', new Webhook(env.CLERK_WEBHOOK_SECRET).sign('msg_test', new Date(time * 1000), body));
  }
  return new Request(origin + provider, { body, headers, method: 'POST' });
}

describe('Folio receiver → protected application handlers', () => {
  beforeAll(async () => {
    pg = new PGlite(); database = drizzle(pg, { schema });
    await migrate(database, { migrationsFolder: 'db/migrations' });
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', env.STRIPE_WEBHOOK_SECRET);
    vi.stubEnv('CLERK_WEBHOOK_SECRET', env.CLERK_WEBHOOK_SECRET);
    vi.stubEnv('STRIPE_PRICE_WRITER_MONTHLY', 'price_writer_monthly');
    vi.stubEnv('ZAGAFY_STAGING', 'true');
  });
  afterAll(async () => { vi.unstubAllEnvs(); await pg.close(); });

  it('requires both signatures to survive forwarding and both app transactions to commit', async () => {
    for (const provider of ['clerk','stripe']) {
      const event = provider === 'clerk' ? created : subscription;
      const send = vi.fn<typeof fetch>(async (url, init) => {
        expect(url).toBe(target + provider);
        expect(init?.redirect).toBe('error');
        const req = new NextRequest(new Request(url, init));
        expect(req.headers.get('x-vercel-trusted-oidc-idp-token')).toBe('test-identity');
        for (const h of ['cookie','authorization','x-forwarded-host']) expect(req.headers.has(h)).toBe(false);
        expect(await req.clone().text()).toBe(JSON.stringify(event, null, 2) + '\n');
        return provider === 'clerk' ? clerk(req) : stripe(req);
      });
      for (let attempt = 0; attempt < 2; attempt++) {
        const result = await receive(provider, signed(provider, event), env, identity, send);
        expect(result.status).toBe(204);
        expect(await result.text()).toBe('');
      }
      expect(send).toHaveBeenCalledTimes(2);
      if (provider === 'clerk') await pg.exec("UPDATE users SET stripe_customer_id = 'cus_spec' WHERE id = 'user_spec'");
    }
    expect((await pg.query('SELECT name,plan FROM users')).rows).toEqual([{ name: 'María', plan: 'writer' }]);
    expect((await pg.query('SELECT id FROM stripe_events')).rows).toEqual([{ id: 'evt_spec' }]);
  });

  it.each(['stripe','clerk'])('rejects invalid %s requests before obtaining a token', async provider => {
    const event = provider === 'stripe' ? subscription : created;
    const valid = signed(provider, event);
    const getToken = vi.fn(), send = vi.fn();
    const test = (request: Request, config = env) => receive(provider, request, config, getToken, send);
    const req = (body: string, url = valid.url) => new Request(url, { method: 'POST', headers: valid.headers, body });
    expect((await test(req('{}'))).status).toBe(401);
    expect((await test(signed(provider, event, true))).status).toBe(401);
    expect((await test(req('x'.repeat(1024 * 1024 + 1)))).status).toBe(413);
    expect((await test(req('{}', valid.url + '?target=elsewhere'))).status).toBe(404);
    expect((await test(req('{}', origin + 'unrelated'))).status).toBe(404);
    expect((await test(new Request(valid.url))).status).toBe(405);
    expect((await test(new Request(valid.url,{method:'POST',body:'x'}))).status).toBe(415);
    expect((await test(valid, {...env, VERCEL_ENV: 'preview'})).status).toBe(503);
    expect((await test(signed(provider,{...event,type:'other'}))).status).toBe(403);
    expect((await test(signed(provider,provider === 'stripe' ? {...event,livemode:true} : {...event,instance_id:'other'}))).status).toBe(403);
    expect(getToken).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps delivery pending on missing identity, protection pages, errors or ambiguous acknowledgements', async () => {
    const run = (fn: typeof fetch, id = identity) => receive('clerk',signed('clerk',created),env,id,fn);
    const send = vi.fn();
    expect((await run(send,async () => '')).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
    for (const res of [new Response('Sign in'), new Response(null,{status:401}), new Response(null,{status:503}),
      Response.json({ok:true,requestId:'ab',data:{synced:'another'}}), Response.json({ok:false})]) {
      expect((await run(async () => res)).status).toBe(502);
    }
    expect((await run(async () => {throw new Error('timeout')})).status).toBe(502);
  });
});
