import Stripe from 'stripe';

/**
 * Phase 5.7 — Stripe client singleton.
 *
 * Follows the same lazy-init pattern as `db/client.ts`: importing this
 * module is always safe — only calling `stripe()` from code paths that
 * genuinely need Stripe will throw if the secret key is unset.
 */

let cached: Stripe | null = null;

export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !isStripeConfigured()) {
    throw new Error(
      'STRIPE_SECRET_KEY is not set. Add it to .env.local for billing features.',
    );
  }
  if (cached) return cached;
  cached = new Stripe(key, { timeout: 10_000, maxNetworkRetries: 1 });
  return cached;
}

export function isStripeConfigured(): boolean {
  const key = process.env.STRIPE_SECRET_KEY;
  return process.env.ZAGAFY_STAGING === 'true' ? Boolean(key?.startsWith('sk_test_')) : Boolean(key);
}
