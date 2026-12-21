import { describe, it, expect, beforeEach } from 'vitest';

const originalEnv = { ...process.env };

describe('lib/stripe', () => {
  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  describe('isStripeConfigured', () => {
    it('returns false when STRIPE_SECRET_KEY is unset', async () => {
      delete process.env.STRIPE_SECRET_KEY;
      const { isStripeConfigured } = await import('@/lib/stripe');
      expect(isStripeConfigured()).toBe(false);
    });

    it.each(['sk_test_sample', 'rk_test_sample', 'rkcs_test_sample'])('accepts a test secret in staging (%s)', async key => {
      process.env.ZAGAFY_STAGING = 'true';
      process.env.STRIPE_SECRET_KEY = key;
      const { isStripeConfigured } = await import('@/lib/stripe');
      expect(isStripeConfigured()).toBe(true);
    });

    it.each(['sk_live_sample', 'rk_live_sample', 'rkcs_live_sample', 'pk_test_sample', 'rkcs_test_', 'secret_sk_test_x'])(
      'refuses non-sandbox credentials in staging (%s)', async key => {
        process.env.ZAGAFY_STAGING = 'true';
        process.env.STRIPE_SECRET_KEY = key;
        const { isStripeConfigured, stripe } = await import('@/lib/stripe');
        expect(isStripeConfigured()).toBe(false);
        expect(() => stripe()).toThrow();
      });

    it('never reuses a previous Stripe client across a change of credentials', async () => {
      process.env.ZAGAFY_STAGING = 'true';
      process.env.STRIPE_SECRET_KEY = 'sk_test_first';
      const { stripe } = await import('@/lib/stripe');
      const previous = stripe();
      expect(stripe()).toBe(previous);
      process.env.STRIPE_SECRET_KEY = 'rkcs_test_second';
      expect(stripe()).not.toBe(previous);
    });

    it('returns true when STRIPE_SECRET_KEY is set', async () => {
      process.env.STRIPE_SECRET_KEY = 'sk_test_123';
      const { isStripeConfigured } = await import('@/lib/stripe');
      expect(isStripeConfigured()).toBe(true);
    });
  });
});
