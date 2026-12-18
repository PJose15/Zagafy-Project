'use client';

import { useTranslations } from 'next-intl';
import { Begin } from '@/components/front/frame';

export function BlogContent() {
  const t = useTranslations('marketing.blog');
  return <section className="front-width front-section">
    <div className="front-ornament" aria-hidden="true"/>
    <h1>{t('title')}</h1>
    <p className="front-sub">{t('intro')}</p>
    <div className="journal-pages">
      {['world', 'cast', 'voice'].map((id, index) => <article key={id} id={id}>
        <div className="front-kicker">{t('number', { number: ['I', 'II', 'III'][index] })}</div>
        <h2>{t(id + '.title')}</h2>
        <p>{t(id + '.body')}</p>
        <blockquote>{t(id + '.exercise')}</blockquote>
      </article>)}
    </div>
    <div className="front-ctas"><Begin start="draft" label={t('start')}/></div>
  </section>;
}
