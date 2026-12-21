'use client';

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Search, X } from 'lucide-react';
import Link from 'next/link';
import { pageLabel, searchablePages } from '@/components/antiquarian/parchment-sidebar';
import { searchText, toolMatches, useToolDirectory } from '@/components/folio/tool-directory';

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

export default function ToolsPage() {
  const params = useSearchParams();
  const [tour, setTour] = useState(0);
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const t = useTranslations('folio');
  const nav = useTranslations('nav');
  const d = useTranslations('directory');
  const { tasks, pageMatches, featured } = useToolDirectory();
  const q = searchText(query);
  const actions = q ? tasks.filter(item => toolMatches(item.terms, q)) :
    featured.flatMap(key => tasks.filter(item => item.key === key));
  const matches = Object.entries(groups).map(([name, keys]) => ({
    name,
    entries: searchablePages.filter(item => keys.includes(item.key) &&
      pageMatches(item.key, q, t(name), pageLabel(item.key, nav, t), nav(item.key), item.href)),
  })).filter(group => group.entries.length);
  const count = actions.length + matches.reduce((total, group) => total + group.entries.length, 0);

  function startTour() {
    setQuery('');
    setTour(previous => previous + 1);
  }
  function clear() {
    setQuery('');
    input.current?.focus();
  }
  useEffect(() => {
    // Browsing the directory should not summon a touch keyboard.
    if (matchMedia('(pointer: fine) and (min-width: 1101px)').matches) input.current?.focus();
  }, []);
  useEffect(() => {
    if (params.get('tour') !== '1') return;
    const timer = setTimeout(startTour, 0);
    return () => clearTimeout(timer);
  }, [params]);

  return (
    <section className="folio desk-page tools-page">
      {tour > 0 && <OnboardingTour key={tour} />}
      <div className="desk-line"><h1>{t('all')}</h1>
        <button className="f-button" onClick={startTour}>{t('tour')}</button>
      </div>
      <div className="tool-search">
        <Search size={19} aria-hidden="true"/>
        <input ref={input} aria-label={t('find')} type="search" enterKeyHint="search" value={query}
          onChange={e => setQuery(e.target.value)} placeholder={d('search')}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing || !q) return;
            if (e.key === 'Escape') { e.preventDefault(); clear(); }
            if (e.key === 'Enter') {
              e.preventDefault();
              const first = results.current?.querySelector('a');
              if (count === 1) first?.click();
              else first?.focus();
            }
          }}/>
        {query && <button className="f-icon" onClick={clear} aria-label={d('clear')}><X size={17}/></button>}
      </div>
      <p className="sr-only" role="status">{q ? d('result', { count }) : ''}</p>
      <div ref={results}>
        {actions.length > 0 && <section className="quick-tools">
          <h2 className="small-caps">{d(q ? 'matches' : 'quick')}</h2>
          <div>{actions.map(item => <Link key={item.key} href={item.href}>
            <item.icon size={18} aria-hidden="true"/>{item.label}
          </Link>)}</div>
        </section>}
        {matches.length > 0 && <div className="tool-grid">
          {matches.map(({ name, entries }) =>
            <section key={name}>
              <h2 className="chapter-heading">{t(name)}</h2>
              {entries.map(item =>
                <Link key={item.key} href={item.href}><item.icon size={18}/>{pageLabel(item.key, nav, t)}</Link>
              )}
            </section>
          )}
        </div>}
        {!count && <div className="empty-tools">
          <h2>{t('empty')}</h2><p>{d('again')}</p>
          <button className="f-button" onClick={clear}>{d('reset')}</button>
        </div>}
      </div>
    </section>
  );
}
