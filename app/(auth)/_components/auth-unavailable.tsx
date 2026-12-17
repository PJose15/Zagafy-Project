'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

// Embed mode and installations without Clerk can still write locally.
export function AuthUnavailable() {
  const t = useTranslations('arrival');
  return (
    <section className="arrival-local">
      <h2>{t('local')}</h2>
      <p>{t('browser')}</p>
      <Link className="f-button primary" href="/?welcome=1">{t('enter')}</Link>
    </section>
  );
}
