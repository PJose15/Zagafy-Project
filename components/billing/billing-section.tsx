'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CreditCard, ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ParchmentCard } from '@/components/antiquarian';

// Pricing resolves the account's actual plan on the server. Never label a
// returning subscriber as Free or start checkout from a redirect parameter.
export function BillingSection() {
  const t = useTranslations('marketing.pricing');
  const billing = useSearchParams().get('billing');
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_DEPLOYMENT_MODE === 'embed') return null;
  return <ParchmentCard className="space-y-4">
    <h2 className="text-xl font-serif font-semibold text-sepia-900 flex items-center gap-2">
      <CreditCard size={20}/>{t('settings')}
    </h2>
    {billing && ['success','cancelled'].includes(billing) &&
      <p className="text-sepia-700" role="status">{t(billing === 'success' ? 'returned' : 'cancelled')}</p>}
    <Link className="inline-flex items-center min-h-11 gap-2 text-sepia-800 underline" href="/pricing">
      {t('account')} <ArrowRight size={17}/>
    </Link>
  </ParchmentCard>;
}
