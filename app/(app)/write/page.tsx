'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { BookMarked, CheckCheck, History, ListTree, Save, X } from 'lucide-react';
import { ManuscriptEditor } from '@/components/editor/ManuscriptEditor';
import { BeginBook, NewChapter } from '@/components/folio/start';
import { useStory, type Chapter } from '@/lib/store';
import { addVersion } from '@/lib/types/chapter-version';
import { recentChapters, writeUrl } from '@/lib/folio/bookmark';
import { isLexicalJson, wordCount } from '@/lib/editor/serialization';

function Reference({ chapter, update, close }: {
  chapter: Chapter;
  update: (patch: Partial<Chapter>) => void;
  close: () => void;
}) {
  const t = useTranslations('folio');
  const nav = useTranslations('nav');
  const { state } = useStory();
  const [tab, setTab] = useState<'notes' | 'world' | 'cast'>('notes');
  const [search, setSearch] = useState('');
  const items = tab === 'cast'
    ? state.characters.map(c => [c.name, [c.role, c.description, c.coreIdentity].filter(Boolean).join(' · ')])
    : [
        ...state.world_bible.map(s => [s.title, s.content]),
        ...state.locations.map(l => [l.name, l.description]),
        ...state.world_rules.map(r => [r.category, r.rule]),
      ];
  const matches = items.filter(entry => entry.join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { button.current?.focus(); }, []);
  return (
    <aside className="references" aria-label={t('reference')} id="reference"
      onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <div className="desk-line">
        <h2>{t('reference')}</h2>
        <button ref={button} className="f-icon" aria-label={t('back')} onClick={close}><X size={18}/></button>
      </div>
      <div className="ref-tabs">
        {(['notes', 'cast', 'world'] as const).map(key =>
          <button key={key} aria-pressed={tab === key} onClick={() => { setTab(key); setSearch(''); }}>{t(key)}</button>
        )}
      </div>
      {tab === 'notes' ? <>
        <h3>{chapter.title}</h3>
        <textarea aria-label={t('note')} rows={5} value={chapter.summary}
          placeholder={t('noNotes')} onChange={e => update({ summary: e.target.value })} />
        <Link href="/outline">{nav('outline')} →</Link>
        <Link href="/timeline">{nav('timeline')} →</Link>
      </> : <>
        <input type="search" aria-label={t('filter')} placeholder={t('filter')}
          value={search} onChange={e => setSearch(e.target.value)} />
        {matches.map(([name, text], index) => <article key={index}><h3>{name}</h3><p>{text}</p></article>)}
        {!matches.length && <p>{t('missing')}</p>}
        <Link href={tab === 'cast' ? '/characters' : '/bible'}>{nav(tab === 'cast' ? 'characters' : 'bible')} →</Link>
      </>}
      <button className="f-button" onClick={close}>← {t('back')}</button>
    </aside>
  );
}

function Draft({ chapter }: { chapter: Chapter }) {
  const t = useTranslations('folio');
  const nav = useTranslations('nav');
  const versions = useTranslations('versionLabels');
  const router = useRouter();
  const { state, setState, saveNow, saveStatus, projectId } = useStory();
  const snapshot = useRef(false);
  const params = useSearchParams();
  const [showReference, setShowReference] = useState(params.has('reference'));
  const number = state.chapters.findIndex(c => c.id === chapter.id) + 1;
  const update = useCallback((patch: Partial<Chapter>) => {
    setState(prev => ({
      ...prev,
      chapters: prev.chapters.map(c => c.id === chapter.id ? { ...c, ...patch } : c),
    }));
  }, [chapter.id, setState]);

  function onChange(content: string) {
    if (content === chapter.content) return;
    if (!snapshot.current && chapter.content.trim() && !isLexicalJson(chapter.content)) {
      snapshot.current = true;
      void addVersion(chapter.id, chapter.content, versions('beforeRichText'), 'auto-snapshot').catch(() => {});
    }
    update({ content });
  }

  const save = useCallback(() => {
    void saveNow().catch(() => { /* StoryProvider shows a persistent storage alert. */ });
  }, [saveNow]);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        save();
      }
    };
    function toggle() { setShowReference(open => !open); }
    window.addEventListener('keydown', keys);
    window.addEventListener('zagafy:reference', toggle);
    return () => {
      window.removeEventListener('keydown', keys);
      window.removeEventListener('zagafy:reference', toggle);
    };
  }, [save]);
  return (
    <div className="folio writing">
      <section className="paper">
        <div className="draft-bar">
          <select aria-label={t('chapters')} value={chapter.id} onChange={e => router.push(writeUrl(e.target.value))}>
            {state.chapters.map((ch, i) => <option key={ch.id} value={ch.id}>{i + 1}. {ch.title}</option>)}
          </select>
          <NewChapter />
          <button className="f-icon ref-button" aria-expanded={showReference}
            aria-label={t('reference')} onClick={() => setShowReference(!showReference)}>
            <BookMarked size={17}/><span>{t('reference')}</span>
          </button>
          <Link className="f-icon" href="/versions" aria-label={nav('versions')} title={nav('versions')}><History size={17}/></Link>
          <Link className="f-icon" href="/manuscript" aria-label={t('manage')} title={t('manage')}><ListTree size={18}/></Link>
          <button className="f-icon" title={t('save')} aria-label={t('save')} onClick={save}><Save size={17}/></button>
        </div>
        <div className="draft-heading">
          <span className="ribbon" aria-hidden="true">✦</span>
          <label className="small-caps">{t('chapter', { number })}
            <input aria-label={t('title')} value={chapter.title} onChange={e => update({ title: e.target.value })}
              onBlur={() => { if (!chapter.title.trim()) update({ title: t('chapter', { number }) }); }} />
          </label>
        </div>
        <ManuscriptEditor id="draft-text" initialContent={chapter.content} onChange={onChange}
          bookmark={{ project: projectId, chapter: chapter.id }} className="folio-editor" />
        <footer className="desk-line"><span>{t('words', { count: wordCount(chapter.content) })}</span>
          <span role="status">{saveStatus === 'saved' && <CheckCheck size={15} />} {t(saveStatus)}</span>
        </footer>
      </section>
      {showReference && <Reference chapter={chapter} update={update} close={() => {
        setShowReference(false);
        document.getElementById('draft-text')?.focus({ preventScroll: true });
      }} />}
    </div>
  );
}

export default function WritePage() {
  const { state, projectId } = useStory();
  const id = useSearchParams().get('chapter');
  const chapter = state.chapters.find(ch => ch.id === id) ?? recentChapters(state.chapters)[0];
  if (!chapter) return <BeginBook />;
  return <Draft key={projectId + ':' + chapter.id} chapter={chapter} />;
}
