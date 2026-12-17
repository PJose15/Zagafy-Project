'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { BookMarked, CheckCheck, History, ListTree, Save, X, Maximize2, Minimize2, Zap, ChevronLeft, ChevronRight, ArrowUp, ArrowDown } from 'lucide-react';
import { useSession } from '@/lib/session';
import { TypeSettings, useTypography } from '@/components/folio/typography';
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
  const room = useTranslations('writingRoom');
  const manage = useTranslations('manuscript');
  const settings = useTypography();
  const { setFlowChapterId } = useSession();
  const versions = useTranslations('versionLabels');
  const router = useRouter();
  const { state, setState, saveNow, saveStatus, projectId } = useStory();
  const snapshot = useRef(false);
  const params = useSearchParams();
  const [showReference, setShowReference] = useState(params.has('reference'));
  const [focus, setFocus] = useState(params.get('focus') === '1');
  const changeFocus = useCallback((enabled: boolean) => {
    setFocus(enabled);
    if (enabled) setShowReference(false);
    requestAnimationFrame(() => {
      const editor = document.getElementById('draft-text');
      editor?.focus({ preventScroll: true });
      const selection = window.getSelection();
      if (!editor || !selection?.rangeCount || !editor.contains(selection.focusNode)) return;
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      if (rect.height && (rect.top < 86 || rect.bottom > window.innerHeight - 85)) {
        window.scrollBy(0, rect.top - window.innerHeight / 2);
      }
    });
  }, []);
  const number = state.chapters.findIndex(c => c.id === chapter.id) + 1;
  const previous = state.chapters[number - 2];
  const next = state.chapters[number];
  function move(by: -1 | 1) {
    setState(prev => {
      const chapters = [...prev.chapters];
      const index = chapters.findIndex(ch => ch.id === chapter.id);
      if (index < 0 || !chapters[index + by]) return prev;
      [chapters[index], chapters[index + by]] = [chapters[index + by], chapters[index]];
      return { ...prev, chapters };
    });
  }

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
      if (event.defaultPrevented || event.isComposing || document.querySelector('dialog[open],[aria-modal="true"]')) return;
      if (event.key === 'Escape' && focus) changeFocus(false);
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        changeFocus(!focus);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        save();
      }
    };
    function toggle() { setShowReference(open => !open); }
    window.addEventListener('keydown', keys, true);
    window.addEventListener('zagafy:reference', toggle);
    return () => {
      window.removeEventListener('keydown', keys, true);
      window.removeEventListener('zagafy:reference', toggle);
    };
  }, [save, focus, changeFocus]);
  return (
    <div className="folio writing" data-focus={focus} data-center={settings.prefs.caret} style={settings.style}>
      <section className="paper">
        <div className="draft-bar">
          {focus && <span className="focus-title">{chapter.title}</span>}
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
          <button className="f-icon flow-link" title={nav('flow')} aria-label={nav('flow')}
            onClick={() => { setFlowChapterId(chapter.id); router.push('/flow'); }}>
            <Zap size={17}/><span>{nav('flow')}</span>
          </button>
          <TypeSettings settings={settings} />
          <button className="f-icon focus-trigger" aria-pressed={focus} aria-label={room(focus ? 'exit' : 'focus')}
            aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter" title={room(focus ? 'exit' : 'focus') + ' (Ctrl / ⌘ ⇧ Enter)'}
            onMouseDown={e => e.preventDefault()} onClick={() => changeFocus(!focus)}>
            {focus ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}
            <span>{room(focus ? 'exit' : 'focus')}</span>
          </button>
        </div>
        <div className="draft-heading">
          <span className="ribbon" aria-hidden="true">✦</span>
          <label className="small-caps">{t('chapter', { number })}
            <input aria-label={t('title')} value={chapter.title} onChange={e => update({ title: e.target.value })}
              onBlur={() => { if (!chapter.title.trim()) update({ title: t('chapter', { number }) }); }} />
          </label>
        </div>
        <ManuscriptEditor id="draft-text" initialContent={chapter.content} onChange={onChange}
          spellCheck={settings.prefs.check} centerLine={settings.prefs.caret}
          bookmark={{ project: projectId, chapter: chapter.id }} className="folio-editor" />
        <footer className="desk-line"><span>{t('words', { count: wordCount(chapter.content) })}</span>
          <nav className="chapter-step" aria-label={t('manage')}>
            {previous && <Link className="f-icon" aria-label={room('previous')} title={previous.title}
              href={writeUrl(previous.id)}><ChevronLeft size={17}/></Link>}
            {state.chapters.length > 1 && <>
              <button className="f-icon" disabled={!previous} onClick={() => move(-1)}
                aria-label={manage('moveUpAria', { title: chapter.title })} title={manage('moveUpAria', { title: chapter.title })}>
                <ArrowUp size={16}/>
              </button>
              <small aria-live="polite">{number} / {state.chapters.length}</small>
              <button className="f-icon" disabled={!next} onClick={() => move(1)}
                aria-label={manage('moveDownAria', { title: chapter.title })} title={manage('moveDownAria', { title: chapter.title })}>
                <ArrowDown size={16}/>
              </button>
            </>}
            {next && <Link className="f-icon" aria-label={room('next')} title={next.title}
              href={writeUrl(next.id)}><ChevronRight size={17}/></Link>}
          </nav>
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
