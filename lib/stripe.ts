import Stripe from 'stripe';

/**
 * Phase 5.7 — Stripe client singleton.
 *
 * Follows the same lazy-init pattern as `db/client.ts`: importing this
 * module is always safe — only calling `stripe()` from code paths that
 * genuinely need Stripe will throw if the secret key is unset.
 */

let cached: { key: string; client: Stripe } | null = null;

/** Standard, restricted and temporary claimable sandbox secrets. */
export function isStripeTestKey(key: string | undefined): boolean {
  return typeof key === 'string' && /^(?:sk|rk|rkcs)_test_[A-Za-z0-9_-]+$/.test(key);
}

export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !isStripeConfigured()) {
    throw new Error(
      'STRIPE_SECRET_KEY is not set. Add it to .env.local for billing features.',
    );
  }
  if (cached?.key === key) return cached.client;
  const client = new Stripe(key, { timeout: 10_000, maxNetworkRetries: 1 });
  cached = { key, client };
  return client;
}

export function isStripeConfigured(): boolean {
  const key = process.env.STRIPE_SECRET_KEY;
  return process.env.ZAGAFY_STAGING === 'true' ? isStripeTestKey(key) : Boolean(key);
}
