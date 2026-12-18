'use client';

import { useTranslations } from 'next-intl';
import { Tour } from './tour';
import { StartingPoints } from './welcome';

export function FeaturesContent() {
  const t = useTranslations('marketing.features');
  return <>
    <Tour full/>
    <section className="front-width extras">
      <h2>{t('title')}</h2>
      <dl>{['focus', 'practice', 'light', 'mobile', 'offline', 'books'].map(id => <div key={id}>
        <dt>{t(id)}</dt><dd>{t(id + 'Detail')}</dd>
      </div>)}</dl>
    </section>
    <StartingPoints/>
  </>;
}
