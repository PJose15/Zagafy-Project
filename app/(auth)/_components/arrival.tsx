'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowRight } from 'lucide-react';
import { useVisitor } from '@/components/front/frame';
import { AuthUnavailable } from './auth-unavailable';
import { entryFor, type EntryQuery } from '@/lib/folio/entry';

export function Arrival({ signup, query, children }: {
  signup: boolean; query: EntryQuery; children: React.ReactNode;
}) {
  const { accounts } = useVisitor();
  const entry = entryFor(query);
  const t = useTranslations('marketing.auth');
  const start = useTranslations('marketing.start');
  const pricing = useTranslations('marketing.pricing');
  const plan = entry.plan;
  const amount = entry.interval === 'yearly' ? plan?.yearlyPrice : plan?.monthlyPrice;
  return <div className="arrival-page front-width">
    <section>
      <Link className="front-kicker" href="/welcome">{t('back')}</Link>
      <h1>{t(signup ? 'join' : 'return')}</h1>
      <p>{entry.start ? start(entry.start + 'Detail') : t(signup ? 'paths' : 'resume')}</p>
      {plan && <div className="chosen-plan">
        <strong>{plan.name} · ${amount} {pricing(entry.interval + 'Period')}</strong>
        <p>{t(accounts ? 'review' : 'localPlan')}</p>
        <Link className="front-link" href={'/pricing?interval=' + entry.interval}>{t('change')}</Link>
      </div>}
      {accounts && <Link className="front-link" href={signup ? entry.signin : entry.signup}>
        {t(signup ? 'existing' : 'new')} <ArrowRight size={16}/>
      </Link>}
      <div className="front-ornament" aria-hidden="true"/>
    </section>
    <div className="arrival-account">
      {accounts ? children : <AuthUnavailable start={entry.start} signup={signup}/>}
    </div>
  </div>;
}
