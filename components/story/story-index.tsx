'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeft, ArrowUpRight, BookOpen, ChevronRight, Clock, Feather, FileText, Landmark, MapPin, Network, Pin, Plus, Search, Users, X } from 'lucide-react';
import { useStory, type Chapter } from '@/lib/store';
import { getPlainText } from '@/lib/editor/serialization';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { recentChapters, writeUrl } from '@/lib/folio/bookmark';
import { type Kind, type Entry, keyOf, kinds, mentions, normalize, searchable, storyEntries, storyUrl, titleOf } from '@/lib/folio/story-index';
import { EntryForm } from './entry-form';
import { EntryDetail } from './entry-detail';

const symbols = { character: Users, relationship: Network, event: Clock, place: MapPin, rule: Landmark, lore: BookOpen };
const destinations: Partial<Record<Kind, string>> = {
  character: '/characters', relationship: '/characters', event: '/timeline', lore: '/bible',
};

export function IndexLink({ kind, entry }: { kind: Kind; entry?: string }) {
  const t = useTranslations('storyIndex');
  return <Link className="index-link" href={storyUrl(kind, entry)}>
    <BookOpen size={15}/>{t(entry ? 'connections' : 'heading')}<ArrowUpRight size={14}/>
  </Link>;
}

function Overview() {
  const { state, updateField } = useStory();
  const t = useTranslations('bible');
  const s = useTranslations('storyIndex');
  return <details className="story-overview">
    <summary>{s('overview')}</summary>
    <div className="story-form">
      <label>{t('synopsisLabel')}<textarea rows={4} value={state.synopsis}
        onChange={e => updateField('synopsis', e.target.value)}/></label>
      <label>{t('styleLabel')}<textarea rows={3} value={state.style_profile}
        onChange={e => updateField('style_profile', e.target.value)}/></label>
      <label>{t('intentLabel')}<textarea rows={3} value={state.author_intent}
        onChange={e => updateField('author_intent', e.target.value)}/></label>
    </div>
  </details>;
}

type Side = { chapter: Chapter; onEditing: (editing: boolean) => void; close: () => void; selection: string; visible: boolean };
type Props = { side?: Side; section?: string | null; initialKey?: string | null };

export function StoryIndex({ side, section, initialKey }: Props) {
  const t = useTranslations('storyIndex');
  const f = useTranslations('folio');
  const bible = useTranslations('bible');
  const { state, setState, saveStatus } = useStory();
  const { characters, timeline_events, locations, world_rules, world_bible } = state;
  const entries = useMemo(() => storyEntries({ characters, timeline_events, locations, world_rules, world_bible }),
    [characters, timeline_events, locations, world_rules, world_bible]);
  const initial = initialKey ? entries.find(e => keyOf(e) === initialKey) : undefined;
  const chapter = side?.chapter;
  const [kind, setKind] = useState<Kind | 'notes'>(initial?.kind ?? kinds.find(k => k === section) ?? (side ? 'notes' : 'character'));
  const [trail, setTrail] = useState<string[]>(initial ? [keyOf(initial)] : []);
  const [form, setForm] = useState<{ kind: Kind; edit?: string; seed?: string; pair?: [string, string] }>();
  useUnsavedChanges(!!form, true);
  const onEditing = side?.onEditing;
  useEffect(() => { onEditing?.(!!form); }, [form, onEditing]);
  const [search, setSearch] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  // Scan only while the suggestions are visible and the author has paused.
  const prose = side?.visible && kind === 'notes' && !form && !trail.length && !search ? chapter?.content : '';
  const [deferred, setDeferred] = useState(prose);
  useEffect(() => {
    const timer = setTimeout(() => setDeferred(prose), prose ? 250 : 0);
    return () => clearTimeout(timer);
  }, [prose]);
  const refs = chapter?.storyRefs;
  const mentioned = useMemo(() => deferred ? mentions(entries, getPlainText(deferred))
    .filter(entry => !refs?.includes(keyOf(entry))) : [], [entries, deferred, refs]);
  const pinned = useMemo(() => refs?.length ? entries.filter(e => refs.includes(keyOf(e))) : [], [entries, refs]);
  const query = normalize(search);
  const matches = useMemo(() => entries.filter(entry => query
    ? (searchable(entry) + ' ' + normalize(t('plural.' + entry.kind)) +
      (entry.kind === 'lore' ? ' ' + normalize(bible('category.' + entry.value.category)) : '')).includes(query)
    : entry.kind === kind), [entries, query, t, bible, kind]);
  const focusedKey = trail[trail.length - 1];
  const selected = (focusedKey ? entries.find(e => keyOf(e) === focusedKey) : undefined) ?? (!side ? matches[0] : undefined);
  const editing = form?.edit ? entries.find(e => keyOf(e) === form.edit) : undefined;
  const recent = !side ? recentChapters(state.chapters)[0] : undefined;
  const detail = !!form || !!(focusedKey && selected);
  const active = selected && detail ? selected.kind : kind;
  const compact = !!side;

  useEffect(() => {
    if (side?.visible) closeButton.current?.focus({ preventScroll: true });
  }, [side?.visible]);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
    if (panel.current && (focusedKey || form)) {
      if (!compact && window.matchMedia('(max-width:945px)').matches) {
        panel.current.scrollIntoView({ block: 'start' });
      }
      panel.current.scrollTop = 0;
      panel.current.focus({ preventScroll: true });
    }
  }, [focusedKey, form, kind, compact]);

  function choose(next: Kind | 'notes') {
    setKind(next);
    setForm(undefined);
    setTrail([]);
    setSearch('');
  }
  function open(e: Entry) {
    const key = keyOf(e);
    setTrail(prev => prev.includes(key) ? prev.slice(0, prev.indexOf(key) + 1) : [...prev, key]);
  }
  function rows(list: Entry[]) {
    return list.map((item, index) => {
      const Icon = symbols[item.kind];
      const key = keyOf(item);
      const caption = item.kind === 'character' ? item.value.role
        : item.kind === 'event' ? item.value.date
        : item.kind === 'lore' ? bible('category.' + item.value.category)
        : item.kind === 'rule' ? item.value.category
        : item.kind === 'relationship' ? item.value.dynamics : item.value.importance;
      return <button type="button" key={key} className="index-row" aria-current={selected === item ? 'true' : undefined}
        onClick={() => setTrail([key])}>
        {kind === 'event' && !query ? <i>{index + 1}</i> : <Icon size={16}/>}
        <span><strong>{titleOf(item)}</strong><small>{caption || t('singular.' + item.kind)}</small></span>
        {refs?.includes(key) ? <Pin size={14}/> : <ChevronRight size={15}/>}
      </button>;
    });
  }
  function add(type: Kind) {
    if (type === 'relationship' && characters.length < 2) {
      choose('character');
      setForm({ kind: 'character' });
    } else {
      setForm({ kind: type, seed: side?.selection });
    }
  }
  const list = (
    <div className="index-list">
      <label className="index-search"><Search size={16}/>
        <input type="search" value={search} placeholder={t('search')} aria-label={f('filter')}
          onChange={e => { setSearch(e.target.value); setTrail([]); }}/>
      </label>
      {query ? <>
        <h4>{t('results', { count: matches.length })}</h4>
        {rows(matches)}
        {!matches.length && <p className="story-hint">{f('missing')}</p>}
      </> : kind === 'notes' && chapter ? <>
        <label className="chapter-notes">{f('note')}
          <textarea aria-label={f('note')} rows={3} value={chapter.summary} placeholder={f('noNotes')}
            onChange={e => {
              const summary = e.target.value;
              setState(prev => ({ ...prev, chapters: prev.chapters.map(ch => ch.id === chapter.id ? { ...ch, summary } : ch) }));
            }}/>
        </label>
        <h4><Pin size={13}/>{t('pinned')}</h4>
        {pinned.length ? rows(pinned) : <p className="story-hint">{t('noPins')}</p>}
        {mentioned.length > 0 && <><h4>{t('mentions')}</h4>{rows(mentioned)}</>}
      </> : kind !== 'notes' && <>
        {kind === 'lore' && <Overview/>}
        {kind === 'relationship' && characters.length < 2 && <p className="story-hint">{t('needTwo')}</p>}
        <button className="story-add" type="button" onClick={() => add(kind)}>
          <Plus size={16}/>{t('new.' + (kind === 'relationship' && characters.length < 2 ? 'character' : kind))}
        </button>
        {rows(matches)}
        {!matches.length && <p className="story-hint">{t('empty.' + kind)}</p>}
        {destinations[kind] && <Link className="index-link" href={destinations[kind]!}>
          {t('more.' + kind)}<ArrowUpRight size={14}/>
        </Link>}
      </>}
    </div>
  );
  const content = (
    <div className="story-index" data-detail={detail} data-form={!!form}>
      {!form && !(side && detail) && <>
        <nav className="index-tabs" aria-label={t('heading')}>
          {side && <button className="index-notes" type="button" aria-pressed={kind === 'notes' && !query}
            onClick={() => choose('notes')}><FileText size={15}/>{f('notes')}<span>{pinned.length}</span></button>}
          {kinds.map(k => {
            const Icon = symbols[k];
            return <button type="button" key={k} aria-pressed={kind === k && !query} onClick={() => choose(k)}>
              <Icon size={16}/>{t('plural.' + k)}
            </button>;
          })}
        </nav>
        {side?.selection && !query && <div className="capture-line">
          <span>“{side.selection}”</span>
          <button type="button" onClick={() => setSearch(side.selection)}><Search size={14}/>{t('lookUp')}</button>
        </div>}
      </>}
      <div className="index-spread">
        {!form && !(side && detail) && list}
        {(form || selected) && <div className="index-page" ref={panel} tabIndex={-1}>
          {!form && focusedKey && <button type="button" className="story-quiet index-back"
            onClick={() => setTrail(prev => prev.slice(0, -1))}><ArrowLeft size={15}/>{t('back')}</button>}
          {form ? (form.edit && !editing
            ? <button type="button" onClick={() => choose(form.kind)}>{t('gone')}</button>
            : <EntryForm pair={form.pair} kind={form.kind} entry={editing} initialText={form.seed} chapterId={chapter?.id}
              cancel={() => setForm(undefined)} onDone={key => {
                if (!form.edit) { setKind(form.kind); setTrail([key]); setSearch(''); }
                setForm(undefined);
              }}/>)
            : selected && <EntryDetail key={keyOf(selected)} entry={selected} entries={entries} chapter={chapter}
              reverse={(from, to) => setForm({ kind: 'relationship', pair: [from, to] })}
              open={open} edit={() => setForm({ kind: selected.kind, edit: keyOf(selected) })}
              removed={() => choose(selected.kind)}/>}
        </div>}
        {!side && !selected && !form && <div className="index-blank">
          <Feather size={32}/><h3>{t('blank')}</h3><p>{t('blankHint')}</p>
        </div>}
      </div>
    </div>
  );

  if (!side) return (
    <section className="folio desk-page index-book">
      <div className="desk-line">
        <div><span className="small-caps">{state.title}</span><h1>{t('heading')}</h1></div>
        {recent && <Link className="f-button" href={writeUrl(recent.id)}><Feather size={15}/>{f('back')}</Link>}
      </div>
      {content}
      <p className="story-hint" role="status">{f(saveStatus)}</p>
    </section>
  );
  return (
    <aside className="references" hidden={!side.visible} aria-label={f('reference')} id="reference">
      <div className="ref-heading"><h2>{f('reference')}</h2>
        <button type="button" ref={closeButton} className="f-icon" aria-label={t('close')} onClick={side.close}><X size={18}/></button>
      </div>
      <div className="ref-scroll" ref={scroll}>
        {content}
        {!form && <Link className="index-link" href={storyUrl(active === 'notes' ? 'character' : active, focusedKey)}>
          {t('heading')}<ArrowUpRight size={14}/>
        </Link>}
      </div>
      <button className="f-button" type="button" onClick={side.close}><ArrowLeft size={15}/>{f('back')}</button>
    </aside>
  );
}
