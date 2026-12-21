'use client';

import Link from 'next/link';
import { ArrowRight, BookMarked, ChevronRight, Feather, Coffee } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useProfile } from '@/hooks/use-profile';
import { useStory } from '@/lib/store';
import { readingExcerpt, wordCount } from '@/lib/editor/serialization';
import { bookmarks, recentChapters, writeUrl } from '@/lib/folio/bookmark';
import { WordGoalBar } from '@/components/dashboard/word-goal-bar';
import { usePractice } from '@/hooks/use-practice';
import { DeskWeek } from './practice';
import { BeginBook, NewBook } from './start';

export function WritingDesk({ totalWords }: { totalWords: number }) {
  const t = useTranslations('folio');
  const index = useTranslations('storyIndex');
  const { profile } = useProfile();
  const { state, projectId } = useStory();
  const { prefs, change, failed } = usePractice(projectId);
  const practice = useTranslations('practice');
  const marks = bookmarks(projectId);
  const recent = recentChapters(state.chapters, marks);
  const current = recent[0];
  if (!current) return <BeginBook />;
  const destination = recent.find(ch => ch.id === prefs.chapter) ?? current;
  const excerpt = readingExcerpt(current.content, marks.find(mark => mark.id === current.id));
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
          <div className="small-caps">{t('resume')} · {t('chapter', {number: state.chapters.indexOf(current) + 1})}{!prefs.hideCounts && ' · ' + t('words', {count: wordCount(current.content)})}</div>
          <h2>{current.title}</h2>
          <p>{excerpt || current.summary || t('draft')}</p>
          <div className="resume-actions">
          <Link className="f-button primary" href={writeUrl(current.id)}>
            <Feather size={17}/>{t('bookmark')}<ArrowRight size={16}/>
          </Link>
          <Link className="practice-link" href={writeUrl(current.id) + '&ritual=1'}><Coffee size={17}/>{practice('ritual')}</Link>
          </div>
        </div>
      </article>
      {prefs.cue && <aside className="next-line">
        <div className="desk-line">
          <Link className="practice-link" href={writeUrl(destination.id)}>{practice('next')} · {destination.title} →</Link>
          <button className="practice-link" onClick={() => change({ cue: '', chapter: '' })}>{practice('clear')}</button>
        </div>
        <p>{prefs.cue}</p>
        {failed && <div role="alert">{practice('failed')}</div>}
      </aside>}
      <div className="desk-columns">
        <section>
          <div className="desk-line chapter-heading">
            <h2>{t('recent')}</h2><Link href="/outline">{t('viewOutline')} →</Link>
          </div>
          {recent.slice(0, 5).map((ch, i) =>
            <Link className="chapter-link" href={writeUrl(ch.id)} key={ch.id}>
              <small>{state.chapters.indexOf(ch) + 1}</small>
              <strong>{ch.title}</strong><i />
              <span>{!prefs.hideCounts && t('words', {count: wordCount(ch.content)})}</span>
              {i ? <ChevronRight size={14}/> : <Feather size={14}/>}
            </Link>
          )}
        </section>
        <section>
          <DeskWeek project={projectId}/>
          {!prefs.hideCounts && <div className="folio-goal">
            <span aria-hidden="true">Z</span>
            <div><h3>{t('goal')}</h3><WordGoalBar totalWords={totalWords}/></div>
          </div>}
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
