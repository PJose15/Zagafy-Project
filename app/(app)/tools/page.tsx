'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { pageLabel, searchablePages } from '@/components/antiquarian/parchment-sidebar';

const OnboardingTour = dynamic(
  () => import('@/components/onboarding/onboarding-tour').then(mod => mod.OnboardingTour),
  { ssr: false },
);

const groups = {
  books: ['dashboard', 'projects', 'import'],
  writing: ['write', 'manuscript', 'outline', 'flow', 'writingMap', 'sprints'],
  story: ['storyIndex', 'bible', 'characters', 'timeline', 'relationships', 'places', 'worldRules', 'conflicts', 'canon'],
  assist: ['assistant', 'characterChat'],
  review: ['storyBrain', 'reader', 'versions', 'publishing'],
  account: ['settings'],
};
const normalize = (text: string) => text.toLocaleLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

export default function ToolsPage() {
  const params = useSearchParams();
  const [tour, setTour] = useState(() => params.get('tour') === '1' ? 1 : 0);
  const [query, setQuery] = useState('');
  const t = useTranslations('folio');
  const nav = useTranslations('nav');
  const matches = Object.entries(groups).map(([name, keys]) => ({
    name,
    entries: searchablePages.filter(item => keys.includes(item.key) &&
      normalize([t(name), pageLabel(item.key, nav, t), nav(item.key), item.href].join(' ')).includes(normalize(query.trim()))),
  })).filter(group => group.entries.length);
  return (
    <section className="folio desk-page">
      {tour > 0 && <OnboardingTour key={tour} />}
      <div className="desk-line"><h1>{t('all')}</h1>
        <button className="f-button" onClick={() => { setQuery(''); setTour(previous => previous + 1); }}>
          {t('tour')}
        </button>
      </div>
      <label className="tool-search">
        <Search size={19}/>
        <input autoFocus aria-label={t('find')} type="search" value={query}
          onChange={e => setQuery(e.target.value)} placeholder={t('find')}/>
      </label>
      <div className="tool-grid">
        {matches.map(({ name, entries }) =>
          <section key={name}>
            <h2 className="chapter-heading">{t(name)}</h2>
            {entries.map(item =>
              <Link key={item.key} href={item.href}><item.icon size={18}/>{pageLabel(item.key, nav, t)}</Link>
            )}
          </section>
        )}
        {!matches.length && <p role="status">{t('empty')}</p>}
      </div>
    </section>
  );
}
