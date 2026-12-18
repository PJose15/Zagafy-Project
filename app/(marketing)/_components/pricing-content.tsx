'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowRight, Check, ArrowUpRight } from 'lucide-react';
import { parseApiResponse } from '@/lib/parse-api-response';
import { PLANS, PLAN_LIMITS, type PlanId } from '@/lib/billing';
import { entryFor, type Interval, type CheckoutOption } from '@/lib/folio/entry';
import { Begin } from '@/components/front/frame';

function Payment({ choice }: { choice?: CheckoutOption }) {
  const t = useTranslations('marketing.pricing');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function open() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch(choice ? '/api/billing/checkout' : '/api/billing/portal', {
        method: 'POST',
        ...(choice && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(choice) }),
      });
      const result = await parseApiResponse<{ url: string }>(response);
      if (!result.ok || !result.data.url) throw new Error();
      const target = new URL(result.data.url);
      if (target.protocol !== 'https:' || !['checkout.stripe.com', 'billing.stripe.com'].includes(target.hostname)) {
        throw new Error();
      }
      window.location.assign(target.href);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  return <div>
    <button className="front-button" disabled={busy} onClick={open}>
      {t(busy ? 'opening' : choice ? 'checkout' : 'manage')} <ArrowUpRight size={18}/>
    </button>
    {failed && <p role="alert">{t('failed')}</p>}
  </div>;
}

export function PricingContent({ current, interval, selected, available, configured }: {
  current: PlanId | null; interval: Interval; selected?: PlanId; available: PlanId[]; configured: boolean;
}) {
  const t = useTranslations('marketing.pricing');
  const yearly = interval === 'yearly';
  const plan = PLANS.find(p => p.id === selected);
  const paid = current && current !== 'free';
  const label = (id: PlanId) => id === 'free' ? t('free') : PLANS.find(p => p.id === id)!.name;
  const priceKey = yearly ? 'yearlyPrice' : 'monthlyPrice';

  return <section className="front-width front-section plan-page">
    <div className="front-ornament" aria-hidden="true"/>
    <h1>{t('title')}</h1>
    <p className="front-sub">{t('intro')}</p>
    {current && <div className="plan-account">
      <span>{t('current', { name: label(current) })}</span>
      {paid && configured && <Payment/>}
      <Link href="/" className="front-link">{t('back')} <ArrowRight size={16}/></Link>
    </div>}
    <nav className="plan-switch" aria-label={t('cycle')}>
      {(['monthly', 'yearly'] as const).map(value =>
        <Link key={value} aria-current={interval === value ? 'true' : undefined} scroll={false}
          href={selected ? entryFor({plan: selected, interval: value}).afterSignup : '/pricing?interval=' + value}>
          {t(value)}
        </Link>)}
    </nav>
    <p className="plan-terms">{t(yearly ? 'yearlyInfo' : 'monthlyInfo')}</p>
    {!available.length && <p className="plan-availability">{t('unavailable')}</p>}
    {!paid && plan && plan.id !== 'free' && <section id="review" className="plan-review">
      <div>
        <span className="front-kicker">{t('review')}</span>
        <h2>{plan.name} · ${plan[priceKey]} {t(interval + 'Period')}</h2>
        <p>{t(!available.includes(plan.id) ? 'preview' : 'confirm')}</p>
      </div>
      {current && available.includes(plan.id)
        ? <Payment key={plan.id + interval} choice={{ plan: plan.id, interval }}/>
        : current ? <Link href="/" className="front-link">{t('back')}</Link>
          : <Link href={entryFor({plan: plan.id, interval}).signup} className="front-button">{t('register')}</Link>}
    </section>}
    <div className="plan-grid">
      {PLANS.map(p => {
        const limits = PLAN_LIMITS[p.id];
        const canBuy = available.includes(p.id);
        const entry = entryFor({ plan: p.id, interval });
        return <article key={p.id} className="plan-card" data-highlight={p.id === (selected ?? current ?? 'writer')}>
          <h2>{label(p.id)}</h2>
          <p>{t(p.id + 'Detail')}</p>
          <div className="plan-price"><strong>${p[priceKey]}</strong> {t(interval + 'Period')}</div>
          {yearly && <p className="plan-saving">{p.id === 'free' ? t('noCharge') :
            t('saving', { amount: p.monthlyPrice * 12 - p.yearlyPrice })}</p>}
          <ul>
            {[Number.isFinite(limits.maxStories)
              ? t('limited', { books: limits.maxStories, chapters: limits.maxChaptersPerStory }) : t('unlimited'),
              t('calls', { count: limits.aiCallsPerMonth }),
              t(limits.cloudSync ? 'sync' : 'local'),
              t('team', { count: limits.maxCollaborators })].map(item =>
                <li key={item}><Check size={16}/>{item}</li>)}
          </ul>
          {current === p.id ? <strong className="current-plan">{t('yours')}</strong>
            : paid ? null : p.id === 'free' ? <Begin/> :
              <Link className="front-button" href={current || !canBuy ? entry.afterSignup : entry.signup}>
                {t(canBuy ? 'choose' : 'details', { name: p.name })} <ArrowRight size={15}/>
              </Link>}
        </article>;
      })}
    </div>
    <div className="plan-questions">
      <h2>{t('questions')}</h2>
      {['start','billing','ai','files'].map(key => <details key={key}>
        <summary>{t(key + 'Question')}</summary><p>{t(key + 'Answer')}</p>
      </details>)}
    </div>
  </section>;
}
