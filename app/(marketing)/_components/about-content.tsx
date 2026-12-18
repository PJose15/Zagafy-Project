'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Begin } from '@/components/front/frame';

export function AboutContent() {
  const t = useTranslations('marketing.about');
  return <section className="front-width front-section">
    <div className="front-ornament" aria-hidden="true"/>
    <h1>{t('title')}</h1>
    <article className="letter-page">
      <h2>{t('salutation')}</h2>
      <p>{t('opening')}</p>
      <p>{t('desk')}</p>
      <p>{t('voice')}</p>
      <p>{t('close')}</p>
      <strong>Zagafy</strong>
    </article>
    <div className="front-ctas"><Begin/><Link className="front-link" href="/features">
      {t('tools')} <ArrowRight size={16}/>
    </Link></div>
  </section>;
}
