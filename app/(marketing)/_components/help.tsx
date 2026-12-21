'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Search, ArrowRight } from 'lucide-react';

const topics = ['start','import','write','notes','ai','saves','offline','sync','plans','publish'] as const;
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLocaleLowerCase();

export function Help() {
  const t = useTranslations('marketing.docs');
  const [filter, setFilter] = useState('');
  const query = normalize(filter);
  const rows = topics.filter(id => normalize(t(id + '.title') + ' ' + t(id + '.text')).includes(query));
  return <section className="front-width front-section help-page">
    <div className="front-ornament" aria-hidden="true"/>
    <h1>{t('title')}</h1>
    <label className="help-search">
      <Search size={20}/>
      <input type="search" value={filter} aria-label={t('search')} placeholder={t('search')}
        onChange={e => setFilter(e.target.value)}/>
    </label>
    {!rows.length && <p role="status">{t('empty')}</p>}
    {rows.map(id => <details key={id} id={id} open={!!query || id === 'start'}>
      <summary>{t(id + '.title')}</summary>
      <p>{t(id + '.text')}</p>
    </details>)}
    <div className="front-ctas">
      <Link href="/welcome#begin" className="front-button">{t('begin')} <ArrowRight size={17}/></Link>
      <Link href="/pricing" className="front-link">{t('compare')} <ArrowRight size={16}/></Link>
    </div>
  </section>;
}
