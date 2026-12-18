import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PricingContent } from '@/app/(marketing)/_components/pricing-content';
import { PLAN_LIMITS, PLANS } from '@/lib/billing';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('uses the billing catalog and preserves annual selection for a visitor', () => {
  render(<PricingContent current={null} available={['writer','author','studio']} configured interval="yearly"/>);
  for (const plan of PLANS) {
    expect(screen.getByText('$' + plan.yearlyPrice)).toBeTruthy();
    const calls = PLAN_LIMITS[plan.id].aiCallsPerMonth.toLocaleString('en');
    expect(screen.getByText(calls + ' AI requests per month')).toBeTruthy();
  }
  expect(screen.getByText('Choose Writer').closest('a')?.getAttribute('href')).toBe('/sign-up?plan=writer&interval=yearly');
});

it('requires an explicit click, sends only the plan and interval and allows retry after failure', async () => {
  const post = vi.fn().mockResolvedValue(new Response('{}', { status: 503 }));
  vi.stubGlobal('fetch', post);
  render(<PricingContent current="free" available={['writer']} configured interval="yearly" selected="writer"/>);
  expect(post).not.toHaveBeenCalled();
  const button = screen.getByRole('button', { name: 'Continue to Stripe' });
  fireEvent.click(button);
  expect(post).toHaveBeenCalledWith('/api/billing/checkout', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ plan: 'writer', interval: 'yearly' }),
  }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(button.hasAttribute('disabled')).toBe(false);
});

it('offers subscription management to a paid member and never a second checkout', () => {
  render(<PricingContent current="author" available={['writer']} configured interval="monthly" selected="writer"/>);
  expect(screen.getByRole('button', { name: 'Manage subscription' })).toBeTruthy();
  expect(screen.queryByText('Continue to Stripe')).toBeNull();
});

it('does not offer checkout for an unconfigured billing interval', () => {
  render(<PricingContent current="free" available={[]} configured={false} interval="monthly" selected="studio"/>);
  expect(screen.queryByText('Continue to Stripe')).toBeNull();
  expect(screen.getByText(/Paid checkout is unavailable/)).toBeTruthy();
});
