import { PLANS, type PlanId } from '@/lib/billing';

export type Interval = 'monthly' | 'yearly';
export type EntryQuery = { plan?: unknown; interval?: unknown; start?: unknown };

export const starts = { draft: '/?welcome=1', outline: '/genesis', import: '/import' } as const;
export type Start = keyof typeof starts;

// Accept only known destinations. Never forward arbitrary URLs, prices,
// manuscript text or other query parameters through account creation.
export function entryFor(query: EntryQuery) {
  const start: Start | null = query.start === 'outline' || query.start === 'import' || query.start === 'draft'
    ? query.start : null;
  const plan = PLANS.find(p => p.id !== 'free' && p.id === query.plan &&
    (query.interval === 'monthly' || query.interval === 'yearly'));
  const interval: Interval = query.interval === 'yearly' ? 'yearly' : 'monthly';
  const suffix = plan ? `?plan=${plan.id}&interval=${interval}` : start ? `?start=${start}` : '';
  const review = plan ? '/pricing' + suffix + '#review' : null;
  return {
    plan, interval, start: plan ? null : start,
    signup: '/sign-up' + suffix, signin: '/sign-in' + suffix,
    afterSignup: review ?? starts[start ?? 'draft'],
    afterSignin: review ?? (start ? starts[start] : '/'),
  };
}

export type CheckoutOption = { plan: Exclude<PlanId, 'free'>; interval: Interval };
