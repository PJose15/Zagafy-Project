'use client';

import Link from 'next/link';
import { ArrowRight, BookMarked, ChevronRight, Feather } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useProfile } from '@/hooks/use-profile';
import { useStory } from '@/lib/store';
import { getPlainText, wordCount } from '@/lib/editor/serialization';
import { recentChapters, writeUrl } from '@/lib/folio/bookmark';
import { WordGoalBar } from '@/components/dashboard/word-goal-bar';
import { BeginBook, NewBook } from './start';

export function WritingDesk({ totalWords }: { totalWords: number }) {
  const t = useTranslations('folio');
  const index = useTranslations('storyIndex');
  const { profile } = useProfile();
  const { state } = useStory();
  const recent = recentChapters(state.chapters);
  const current = recent[0];
  if (!current) return <BeginBook />;
  const prose = getPlainText(current.content).trim();
  const excerpt = prose.length > 166 ? '…' + prose.slice(-166).replace(/^\S*\s/, '') : prose;
  const notes = recent.filter(c => c.summary?.trim()).slice(0, 3);
  const name = profile.displayName === 'Writer' ? t('author') : profile.displayName.trim().split(/\s+/)[0] || t('author');
  return (
    <section className="folio desk-page">
      <div className="desk-line">
        <h1>{t('welcome')} <em>{name}.</em></h1>
        <NewBook />
      </div>
      <article className="folio-hero">
        <div>
          <div className="small-caps">{t('resume')} · {t('chapter', {number: state.chapters.indexOf(current) + 1})} · {t('words', {count: wordCount(current.content)})}</div>
          <h2>{current.title}</h2>
          <p>{excerpt || current.summary || t('draft')}</p>
          <Link className="f-button primary" href={writeUrl(current.id)}>
            <Feather size={17}/>{t('bookmark')}<ArrowRight size={16}/>
          </Link>
        </div>
      </article>
      <div className="desk-columns">
        <section>
          <div className="desk-line chapter-heading">
            <h2>{t('recent')}</h2><Link href="/outline">{t('viewOutline')} →</Link>
          </div>
          {recent.slice(0, 5).map((ch, i) =>
            <Link className="chapter-link" href={writeUrl(ch.id)} key={ch.id}>
              <small>{state.chapters.indexOf(ch) + 1}</small>
              <strong>{ch.title}</strong><i />
              <span>{t('words', {count: wordCount(ch.content)})}</span>
              {i ? <ChevronRight size={14}/> : <Feather size={14}/>}
            </Link>
          )}
        </section>
        <section>
          <div className="folio-goal">
            <span aria-hidden="true">Z</span>
            <div><h3>{t('goal')}</h3><WordGoalBar totalWords={totalWords}/></div>
          </div>
          <div className="desk-line chapter-heading"><h2>{t('notes')}</h2>
            <Link href="/story">{index('heading')} →</Link>
          </div>
          {(notes.length ? notes : [current]).map(ch =>
            <Link key={ch.id} className="note-link" href={writeUrl(ch.id) + '&reference=1'}>
              <BookMarked size={17}/><div><strong>{ch.title}</strong><p>{ch.summary || t('noNotes')}</p></div><ChevronRight size={14}/>
            </Link>
          )}
        </section>
      </div>
    </section>
  );
}
