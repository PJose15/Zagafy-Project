import type { Metadata } from 'next';
import { auth } from '@clerk/nextjs/server';
import { isAuthEnabled } from '@/lib/auth';
import { isDatabaseConfigured } from '@/db/client';
import { getUserPlan } from '@/lib/get-user-plan';
import { getStripePriceId, PLANS, resolveAppUrl } from '@/lib/billing';
import { isStripeConfigured } from '@/lib/stripe';
import { entryFor, type EntryQuery } from '@/lib/folio/entry';
import { PricingContent } from '../_components/pricing-content';

export const metadata: Metadata = {
  title: 'Plans and pricing — Zagafy',
  description: 'Compare Free, Writer, Author and Studio by book limits, collaboration, cloud sync and monthly AI requests.',
  alternates: { canonical: '/pricing' },
};

export default async function PricingPage({ searchParams }: { searchParams: Promise<EntryQuery> }) {
  const entry = entryFor(await searchParams);
  const userId = isAuthEnabled() ? (await auth()).userId : null;
  const current = userId ? await getUserPlan(userId) : null;
  const configured = Boolean(isAuthEnabled() && isDatabaseConfigured() && isStripeConfigured() && resolveAppUrl());
  // Only pass availability to the client. Stripe IDs and credentials stay server-side.
  const available = configured ? PLANS.filter(p => p.id !== 'free' &&
    getStripePriceId(p.id, entry.interval)).map(p => p.id) : [];
  return <PricingContent current={current} available={available} configured={configured}
    interval={entry.interval} selected={entry.plan?.id}/>;
}
