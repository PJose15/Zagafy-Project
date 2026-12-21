import Stripe from 'stripe';
import { Webhook } from 'svix';

// Never derive the target, path, or request headers from a callback URL.
const origin = 'https://zagafy-git-codex-folio-writing-desk-pjs-projects-3fa66f1e.vercel.app';
const stripeEvents = new Set([
  'checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated',
  'customer.subscription.deleted', 'invoice.paid', 'invoice.payment_failed',
]);
const clerkEvents = new Set(['user.created', 'user.updated', 'user.deleted']);
const maxBytes = 1024 * 1024;

function reply(status) {
  return new Response(null, { status, headers: { 'cache-control': 'no-store' } });
}

async function readBytes(request) {
  if (Number(request.headers.get('content-length')) > maxBytes) return null;
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, size);
}

function accepted(event, data, stripe) {
  if (!data) return false;
  if (data.skipped === 'duplicate') return true;
  if (stripe) return data.processed === event.type || data.ignored === event.type;
  if (!event.data?.id) return false;
  if (event.type === 'user.deleted') return data.deleted === event.data.id;
  return data.synced === event.data.id;
}

export async function receive(provider, request, env, getIdentity, send = fetch) {
  if (provider !== 'stripe' && provider !== 'clerk') return reply(404);
  const path = '/api/webhooks/' + provider;
  const url = new URL(request.url);
  if (url.pathname !== path || url.search) return reply(404);
  if (request.method !== 'POST') return reply(405);
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return reply(415);
  }

  const stripe = provider === 'stripe';
  const signatures = {};
  for (const name of stripe ? ['stripe-signature'] : ['svix-id', 'svix-timestamp', 'svix-signature']) {
    const value = request.headers.get(name);
    if (!value || value.length > 4096) return reply(401);
    signatures[name] = value;
  }
  // Only the dedicated receiver's stable Vercel deployment may send to Preview.
  const secret = stripe ? env.STRIPE_WEBHOOK_SECRET : env.CLERK_WEBHOOK_SECRET;
  if (env.VERCEL_ENV !== 'production' || !secret?.startsWith('whsec_') ||
      (!stripe && !env.CLERK_INSTANCE_ID)) return reply(503);

  let body, event;
  try {
    body = await readBytes(request);
    if (!body) return reply(413);
    if (stripe) {
      event = Stripe.webhooks.constructEvent(body, signatures['stripe-signature'], secret);
      if (event.livemode !== false || !stripeEvents.has(event.type)) return reply(403);
    } else {
      event = new Webhook(secret).verify(body, signatures);
      if (event.instance_id !== env.CLERK_INSTANCE_ID || !clerkEvents.has(event.type)) return reply(403);
    }
  } catch {
    return reply(401);
  }

  // Send only the raw signed bytes and the provider headers. Never pass on
  // caller cookies, authorization, forwarding headers or upstream response data.
  try {
    const identity = await getIdentity();
    if (!identity) return reply(503);
    const response = await send(origin + path, {
      method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(22000),
      headers: {
        ...signatures, 'content-type': 'application/json',
        'x-vercel-trusted-oidc-idp-token': identity,
      },
    });
    if (response.status !== 200 || !response.headers.get('content-type')?.startsWith('application/json')) {
      return reply(502);
    }
    const result = await response.json();
    if (result.ok !== true || !result.requestId || !accepted(event, result.data, stripe)) return reply(502);
    return reply(204);
  } catch {
    // No raw error logging. A failed or ambiguous delivery must be retried.
    return reply(502);
  }
}
