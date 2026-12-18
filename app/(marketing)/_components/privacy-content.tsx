'use client';

import { Fragment } from 'react';
import { useTranslations } from 'next-intl';

export function PrivacyContent() {
  const t = useTranslations('marketing.privacy');
  const sections = [1, 2, 3, 4, 5, 6].map((n) => ({
    title: t(`s${n}Title`),
    body: t(`s${n}Body`),
  }));

  return (
    <section className="front-width front-section">
      <div className="front-ornament" aria-hidden="true"/>
      <h1>{t('title')}</h1>

      <div className="reading-page">
        <p>{t('lastUpdated')}</p>

        {sections.map((s) => (
          <Fragment key={s.title}>
            <h2>{s.title}</h2>
            <p>{s.body}</p>
          </Fragment>
        ))}
      </div>
    </section>
  );
}
