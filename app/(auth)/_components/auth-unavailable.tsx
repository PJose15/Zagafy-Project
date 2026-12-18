'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { starts, type Start } from '@/lib/folio/entry';

export function AuthUnavailable({ start, signup }: { start: Start | null; signup: boolean }) {
  const t = useTranslations('marketing.auth');
  const labels = useTranslations('marketing.start');
  return <section className="arrival-paper">
    <h2>{t('local')}</h2>
    <p>{t('browser')}</p>
    <Link className="front-button" href={start ? starts[start] : signup ? starts.draft : '/'}>
      {start ? labels(start) : t('enter')} <ArrowRight size={16}/>
    </Link>
    <Link className="front-link" href="/docs">{t('help')}</Link>
  </section>;
}
