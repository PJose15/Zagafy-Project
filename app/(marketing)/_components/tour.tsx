'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowRight, BookMarked, BookOpen, Feather, History, MessageCircle } from 'lucide-react';

const leaves = [
  ['write', Feather], ['world', BookMarked], ['read', MessageCircle],
  ['restore', History], ['print', BookOpen],
] as const;

// An original plate for the sample novel. No author content or app state is loaded.
function Lighthouse() {
  return <svg viewBox="0 0 172 98" aria-hidden="true" className="light-plate" fill="none"
    stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="99" cy="45" r="37" strokeWidth=".7" strokeDasharray="1 3"/>
    <circle cx="105" cy="42" r="23" strokeWidth=".7"/>
    <path d="M15 76h34l14-5 11-4 7 2 10-5 11 1 17 9 14 2h22M70 70l9-40h13l6 35M78 29h15v-3H78zM80 26V15h11v11m-14-11 8-6 9 6zM85 9V5m-2 21V15m5 0v11M95 48H75l2-8h17M73 55h23m-24 6h24M86 44v-2m0-6v-3m0 20v-2m0 15v-5m6-31 5 34M79 20l-47 8m47-10-47-4m60 6 50 10m-50-12 50-4"/>
    <path d="M49 49q6-2 9 3 0-5 6-6m-34-6q5-2 8 2 2-5 7-4m71 13q5-3 7 1 3-4 7-3M3 80h29m6 1h16m10-2h41m8 2h29m6-1h19M15 85h38m5-1h32m14 2h28m6-1h19M39 90h28m9-1h34m8 2h11M69 94h19m5-1h7M50 77l22-5m-11 5 18-6m-9 6 21-10m-11 10 15-10m-4 8 9-8m0 7 5-5m2 6 4-3m0 4 6-2"/>
  </svg>;
}

export function Tour({ full = false }: { full?: boolean }) {
  const t = useTranslations('marketing.tour');
  const [active, setActive] = useState(0);
  const [key] = leaves[active];
  const Title = full ? 'h1' : 'h2';
  return <section id="inside" className="front-tour front-width" aria-labelledby="inside-title">
    <div className="front-ornament" aria-hidden="true"/>
    <Title id="inside-title">{t('heading')}</Title>
    <p className="front-sub">{t('intro')}</p>
    <div className="tour-options" role="group" aria-label={t('select')}>
      {leaves.map(([part, Icon], i) => (
        <button key={part} aria-pressed={active === i} aria-controls="leaf"
          onClick={() => setActive(i)}><Icon size={18}/>{t(part + '.label')}</button>
      ))}
    </div>
    <div className="tour-spread" id="leaf" aria-live="polite" aria-atomic="true">
      <div className="tour-sample" data-leaf={key}>
        <span className="sample-ribbon" aria-hidden="true">✦</span>
        <div className="sample-title">{t('book')}</div>
        {key === 'print' && <Lighthouse/>}
        <h3>{t(key + '.title')}</h3>
        {key === 'write' && <Lighthouse/>}
        <p>{t(key + '.sample')}</p>
        <small>{t(key + '.caption')}</small>
      </div>
      <div className="tour-note">
        <div className="front-kicker">{t('leaf', { number: ['I','II','III','IV','V'][active] })}</div>
        <h3>{t(key + '.heading')}</h3>
        <p>{t(key + '.detail')}</p>
        {full && <p>{t(key + '.extra')}</p>}
        <button className="front-link" onClick={() => setActive((active + 1) % leaves.length)}>
          {t('next', { label: t(leaves[(active + 1) % leaves.length][0] + '.label') })} <ArrowRight size={16}/>
        </button>
      </div>
    </div>
    {!full && <Link className="front-link all-tools" href="/features">{t('all')} <ArrowRight size={16}/></Link>}
  </section>;
}
