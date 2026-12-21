'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { ChapterPicker } from '@/components/folio/chapter-picker';
import { followDraft } from '@/components/folio/visible-page';
import { useToolAction } from '@/hooks/use-tool-action';
import { useIsMobile } from '@/hooks/use-mobile';
import { useModalHygiene } from '@/hooks/use-modal-hygiene';
import { KeyboardOff, MoreHorizontal, MessageCircle, BookMarked, History, ListTree, Save, Maximize2, Minimize2, Zap, ChevronLeft, ChevronRight, ArrowUp, ArrowDown } from 'lucide-react';
import { useSession } from '@/lib/session';
import { TypeSettings, useTypography } from '@/components/folio/typography';
import { ManuscriptEditor } from '@/components/editor/ManuscriptEditor';
import { BeginBook, NewChapter } from '@/components/folio/start';
import { useStory, type Chapter } from '@/lib/store';
import { addVersion } from '@/lib/types/chapter-version';
import { recentChapters, writeUrl } from '@/lib/folio/bookmark';
import { SaveMark } from '@/components/protection/save-mark';
import { recordEdit } from '@/lib/folio/practice';
import { usePractice } from '@/hooks/use-practice';
import { SessionMenu } from '@/components/folio/session-menu';
import { getPlainText, isLexicalJson, wordCount } from '@/lib/editor/serialization';

const StoryIndex = dynamic(() => import('@/components/story/story-index').then(mod => mod.StoryIndex), { ssr: false });
const ReadingRoom = dynamic(() => import('@/components/assistant/reading-room').then(mod => mod.ReadingRoom), { ssr: false });

function Draft({ chapter }: { chapter: Chapter }) {
  const t = useTranslations('folio');
  const nav = useTranslations('nav');
  const ai = useTranslations('reading');
  const touch = useTranslations('touch');
  const phone = useIsMobile();
  const margin = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const room = useTranslations('writingRoom');
  const manage = useTranslations('manuscript');
  const settings = useTypography();
  const { setFlowChapterId } = useSession();
  const versions = useTranslations('versionLabels');
  const router = useRouter();
  const { state, setState, saveNow, projectId } = useStory();
  const snapshot = useRef(false);
  const lastProse = useRef<string | null>(null);
  const { prefs } = usePractice(projectId);
  const unsaved = useTranslations('unsavedChanges');
  const [editingEntry, setEditingEntry] = useState(false);
  const [unsent, setUnsent] = useState(false);
  const canLeave = () => (!editingEntry && !unsent) || window.confirm(unsaved('confirmLeave'));
  const params = useSearchParams();
  const [showReference, setShowReference] = useState(params.has('reference'));
  const [lookup, setLookup] = useState({ key: params.get('entry'), number: 0 });
  const [referenceText, setReferenceText] = useState<string | null>(params.has('reference') ? '' : null);
  const [showAssistant, setShowAssistant] = useState(false);
  const [reading, setReading] = useState({ selection: '', visit: 0 });
  const closeReference = useCallback(() => {
    setShowAssistant(false);
    setShowReference(false);
    requestAnimationFrame(() => {
      const editor = document.getElementById('draft-text');
      editor?.dispatchEvent(new Event('zagafy:resume'));
    });
  }, []);
  const modal = phone && (showReference || showAssistant);
  // Switching to a docked panel must not steal focus from a field or move
  // the bookmark. closeReference restores the exact caret on dismissal.
  useModalHygiene(margin, closeReference, modal, false);
  const toggleReference = useCallback(() => {
    if (showReference) return closeReference();
    const selection = window.getSelection();
    const root = document.getElementById('draft-text');
    const text = selection && root?.contains(selection.anchorNode) && root.contains(selection.focusNode)
      ? selection.toString().trim() : '';
    setShowAssistant(false);
    setReferenceText(text.length <= 160 ? text : '');
    setShowReference(true);
  }, [showReference, closeReference]);
  const toggleAssistant = useCallback(() => {
    setMore(false);
    if (showAssistant) return closeReference();
    const root = document.getElementById('draft-text');
    const selection = window.getSelection();
    const text = selection && root?.contains(selection.anchorNode) && root.contains(selection.focusNode)
      ? selection.toString().trim() : '';
    setReading(prev => ({ selection: text, visit: prev.visit + 1 }));
    setShowReference(false);
    setShowAssistant(true);
  }, [showAssistant, closeReference]);
  const [focus, setFocus] = useState(params.get('focus') === '1');
  const changeFocus = useCallback((enabled: boolean) => {
    setMore(false);
    setFocus(enabled);
    if (enabled) { setShowReference(false); setShowAssistant(false); }
    const opener = document.activeElement;
    requestAnimationFrame(() => {
      // A quick search or reference lookup may already own focus by this frame.
      if (document.activeElement !== opener && document.activeElement !== document.body) return;
      const editor = document.getElementById('draft-text');
      const selection = window.getSelection();
      if (document.activeElement !== editor || !editor?.contains(selection?.focusNode ?? null)) {
        editor?.dispatchEvent(new Event('zagafy:resume'));
      }
      if (!editor || !selection?.rangeCount || !editor.contains(selection.focusNode)) return;
      if (window.matchMedia('(max-width: 1100px), (pointer: coarse)').matches) return followDraft();
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      if (rect.height && (rect.top < 86 || rect.bottom > window.innerHeight - 85)) {
        window.scrollBy(0, rect.top - window.innerHeight / 2);
      }
    });
  }, []);
  useToolAction('focus', () => changeFocus(true));
  useToolAction('notes', () => {
    setLookup(prev => ({ key: null, number: prev.number + 1 }));
    setShowAssistant(false);
    setReferenceText('');
    setShowReference(true);
  });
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
    const prose = getPlainText(content);
    recordEdit(projectId, lastProse.current ?? getPlainText(chapter.content), prose);
    lastProse.current = prose;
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
      if (event.key === 'Escape' && more) {
        event.preventDefault();
        setMore(false);
        document.querySelector<HTMLButtonElement>('.writing .touch-more')?.focus();
        return;
      }
      if (event.key === 'Escape' && (showReference || showAssistant)) {
        event.preventDefault();
        closeReference();
        return;
      }
      if (event.key === 'Escape' && focus) changeFocus(false);
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        toggleAssistant();
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'r') {
        event.preventDefault();
        toggleReference();
      }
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
    function lookupEntry(e: Event) {
      e.preventDefault();
      const key = (e as CustomEvent<string>).detail;
      setLookup(prev => ({ key, number: prev.number + 1 }));
      setShowAssistant(false);
      setReferenceText('');
      setShowReference(true);
    }
    window.addEventListener('zagafy:open-story', lookupEntry);
    window.addEventListener('keydown', keys, true);
    window.addEventListener('zagafy:reference', toggleReference);
    return () => {
      window.removeEventListener('zagafy:open-story', lookupEntry);
      window.removeEventListener('keydown', keys, true);
      window.removeEventListener('zagafy:reference', toggleReference);
    };
  }, [save, more, focus, changeFocus, toggleReference, closeReference, showReference, showAssistant, toggleAssistant]);
  return (
    <div className="folio writing" data-focus={focus} data-center={settings.prefs.caret} style={settings.style}>
      <section className="paper" inert={modal}
        onPointerDown={event => {
          if (more && !(event.target as Element).closest('.draft-bar')) setMore(false);
        }}>
        <div className="draft-bar" data-tools={more}>
          <ChapterPicker current={chapter.id} canLeave={canLeave}/>
          {focus && <span className="focus-title">{chapter.title}</span>}
          <select aria-label={t('chapters')} value={chapter.id} onChange={e => { if (canLeave()) router.push(writeUrl(e.target.value)); }}>
            {state.chapters.map((ch, i) => <option key={ch.id} value={ch.id}>{i + 1}. {ch.title}</option>)}
          </select>
          <NewChapter beforeAdd={canLeave} />
          <button className="f-icon ref-button" aria-expanded={showReference}
            aria-label={t('reference')} title={t('reference') + ' (Alt + R)'} aria-keyshortcuts="Alt+R"
            onMouseDown={e => e.preventDefault()} onClick={toggleReference}>
            <BookMarked size={17}/><span>{t('reference')}</span>
          </button>
          <button type="button" className="f-icon assistant-trigger" aria-label={ai('short')} aria-expanded={showAssistant}
            title={ai('short') + ' (Alt + A)'} aria-keyshortcuts="Alt+A"
            onMouseDown={e => e.preventDefault()} onClick={toggleAssistant}><MessageCircle size={17}/><span>{ai('short')}</span></button>
          <Link className="f-icon" href="/versions" aria-label={nav('versions')} title={nav('versions')}><History size={17}/></Link>
          <Link className="f-icon" href="/manuscript" aria-label={t('manage')} title={t('manage')}><ListTree size={18}/></Link>
          <button className="f-icon" title={t('save')} aria-label={t('save')} onClick={save}><Save size={17}/></button>
          <button className="f-icon flow-link" title={nav('flow')} aria-label={nav('flow')}
            onClick={() => { if (!canLeave()) return; setFlowChapterId(chapter.id); router.push('/flow'); }}>
            <Zap size={17}/><span>{nav('flow')}</span>
          </button>
          <SessionMenu project={projectId} chapter={chapter.id} focus={focus} changeFocus={changeFocus}
            canLeave={canLeave} saveNow={saveNow} ritual={params.get('ritual') === '1'} />
          <TypeSettings settings={settings} />
          <button className="f-icon focus-trigger" aria-pressed={focus} aria-label={room(focus ? 'exit' : 'focus')}
            aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter" title={room(focus ? 'exit' : 'focus') + ' (Ctrl / ⌘ ⇧ Enter)'}
            onMouseDown={e => e.preventDefault()} onClick={() => changeFocus(!focus)}>
            {focus ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}
            <span>{room(focus ? 'exit' : 'focus')}</span>
          </button>
          <button className="touch-only keyboard-off" aria-label={touch('hide')}
            onMouseDown={e => e.preventDefault()} onClick={() => document.getElementById('draft-text')?.blur()}>
            <KeyboardOff size={19}/>
          </button>
          <button className="touch-only touch-more" aria-expanded={more} aria-label={touch('more')}
            onMouseDown={e => e.preventDefault()} onClick={() => setMore(value => !value)}>
            <MoreHorizontal size={21}/>
          </button>
        </div>
        <h1 className="sr-only">{chapter.title || t('chapter', { number })}</h1>
        <div className="draft-heading">
          <span className="ribbon" aria-hidden="true">✦</span>
          <label className="small-caps">{t('chapter', { number })}
            <input aria-label={t('title')} enterKeyHint="next" value={chapter.title}
              onKeyDown={e => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
                e.preventDefault();
                document.getElementById('draft-text')?.dispatchEvent(new Event('zagafy:resume'));
              }}
              onChange={e => update({ title: e.target.value })}
              onBlur={() => { if (!chapter.title.trim()) update({ title: t('chapter', { number }) }); }} />
          </label>
        </div>
        <ManuscriptEditor id="draft-text" initialContent={chapter.content} onChange={onChange}
          spellCheck={settings.prefs.check} centerLine={settings.prefs.caret}
          bookmark={{ project: projectId, chapter: chapter.id }} className="folio-editor" />
        <footer className="desk-line"><span>{!prefs.hideCounts && t('words', { count: wordCount(chapter.content) })}</span>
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
          <SaveMark/>
        </footer>
      </section>
      <div className="margin-layer" ref={margin} role={modal ? 'dialog' : undefined}
        aria-modal={modal || undefined} aria-label={modal ? (showReference ? t('reference') : ai('short')) : undefined}
        onClick={event => { if (event.target === event.currentTarget) closeReference(); }}>
        {reading.visit > 0 && <ReadingRoom side={{ ...reading, chapter, visible: showAssistant, close: closeReference, onDirty: setUnsent }}/>}
        {referenceText !== null && <StoryIndex key={lookup.number} initialKey={lookup.key}
          side={{ chapter, onEditing: setEditingEntry, close: closeReference, selection: referenceText, visible: showReference }}/>}
      </div>
    </div>
  );
}

export default function WritePage() {
  const { state, projectId, revision } = useStory();
  const id = useSearchParams().get('chapter');
  const chapter = state.chapters.find(ch => ch.id === id) ?? recentChapters(state.chapters)[0];
  if (!chapter) return <BeginBook />;
  return <Draft key={projectId + ':' + chapter.id + ':' + revision} chapter={chapter} />;
}
