'use client';

import Link from 'next/link';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeft, ArrowUpRight, Bookmark, BookOpen, Copy, Feather, MessageCircle, NotebookPen, Send, Square, Trash2, X } from 'lucide-react';
import { useStory, type Chapter, type ChatMessage } from '@/lib/store';
import { FlowAssistantSettings } from '@/components/folio/preferences';
import { useConfirm } from '@/components/confirm-dialog';
import { useToast } from '@/components/toast';
import { useAiStatus } from '@/hooks/use-ai-status';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { recentChapters, writeUrl } from '@/lib/folio/bookmark';
import { readingSources } from '@/lib/ai/reading-sources';
import {
  emptyBook, hasEvidence, noteLength, noteLimit, tasks, tones, validReading,
  type Note, type Reading, type Source, type Task, type Tone,
} from '@/lib/ai/reading';
import type { ChatResponseNormal } from '@/lib/types/chat-response';
import { LocalReading } from './local-reading';
import { Memory, ReadingPreview, SourceList } from './reading-context';

interface Finding { level: string; description: string; rootCause: string; affectedElements: string[] }
interface Audit { status: string; risks: Finding[]; suggestedCorrections: string[] }
interface Side { chapter: Chapter; selection: string; visit: number; visible: boolean; close: () => void; onDirty: (dirty: boolean) => void }
type Section = 'talk' | 'sources' | 'memory';

export function ReadingRoom({ side }: { side?: Side }) {
  const t = useTranslations('reading');
  const a = useTranslations('assistant');
  const f = useTranslations('folio');
  const { state, setState, updateField, saveStatus } = useStory();
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const status = useAiStatus();
  const offline = status?.geminiConfigured === false;
  const book = state.assistantBook ?? emptyBook;
  const compact = !!side;
  const visible = !side || side.visible;
  const chapter = side?.chapter ?? recentChapters(state.chapters)[0];
  const [section, setSection] = useState<Section>('talk');
  const [task, setTask] = useState<Task>('ask');
  const [draft, setDraft] = useState<Note | null>(null);
  const [question, setQuestion] = useState('');
  const [checked, setChecked] = useState<string[]>(side?.selection ? ['passage'] : []);
  const [includeNotes, setIncludeNotes] = useState(true);
  const [visit, setVisit] = useState(side?.visit);
  const [local, setLocal] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(12);
  const request = useRef<AbortController | null>(null);
  const questionField = useRef<HTMLTextAreaElement>(null);
  const lastMessage = useRef<HTMLDivElement>(null);
  const dirty = !!draft || !!question.trim();
  useUnsavedChanges(dirty);
  const onDirty = side?.onDirty;
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);

  // Reopening the margin never silently reuses a previous excerpt or grant.
  if (side && side.visit !== visit) {
    setVisit(side.visit);
    setChecked(side.selection ? ['passage'] : []);
    setSection(draft ? 'memory' : 'talk');
    setTask('ask');
    setLocal(false);
    setError('');
    setPending(false);
  }
  useEffect(() => {
    if (visible && compact) questionField.current?.focus({ preventScroll: true });
    return () => { request.current?.abort(); };
  }, [visible, compact]);

  // Keep typing responsive while a large chapter is open. Never submit
  // a stale selection or transcript from a deferred render.
  const deferred = useDeferredValue(state);
  const choices = useMemo(() => visible ? readingSources(deferred,
    deferred.chapters.find(c => c.id === chapter?.id), side?.selection ?? '') : [],
    [deferred, chapter?.id, visible, side?.selection]);
  const active = book.notes.filter(n => n.active);
  const attached = choices.filter(c => checked.includes(c.key));
  const sources: Source[] = attached.map(c => c.source);
  if (includeNotes) for (const n of active) sources.push({ kind: 'note', status: 'reference', title: '', text: n.text });
  const reading: Reading = { task, tone: book.tone, sources };
  const needsEvidence = task === 'continuity' && !hasEvidence(sources);
  const valid = validReading(reading);
  const refreshing = deferred !== state;
  const messages = state.chat_messages.filter(m => m.id !== 'welcome');
  const lastId = messages.at(-1)?.id;
  useEffect(() => {
    if (!lastId || !visible) return;
    const node = lastMessage.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [lastId, visible]);

  function cite(id: string) {
    const index = Number(id.slice(1)) - 1;
    const s = sources[index];
    return s && id === 'S' + (index + 1) ? id + ' · ' + (s.title || t('kind.' + s.kind)) : '';
  }
  function feedback(r: ChatResponseNormal) {
    const list = (heading: string, lines: string[]) => lines?.length ? [heading, ...lines].join('\n') : '';
    return [r.recommendation, list(t('concerns'), r.conflictsDetected), list(t('paths'), r.alternatives),
      list(t('gaps'), r.informationGaps), ...r.confidenceNotes,
      task === 'sample' && r.generatedText ? t('example') + '\n' + r.generatedText : '',
      list(t('cited'), r.contextUsed.map(cite).filter(Boolean))].filter(Boolean).join('\n\n');
  }
  function audit(r: Audit) {
    const findings = r.risks.map(risk => [
      a('riskLevel.' + risk.level) + ' · ' + risk.description,
      risk.rootCause && risk.affectedElements.length
        ? '“' + risk.rootCause + '”\n' + risk.affectedElements.map(cite).join(' · ') : t('unverified'),
    ].join('\n'));
    return [r.status === 'Clear' ? t('clear') : t('check'), ...findings,
      r.suggestedCorrections.length ? [t('paths'), ...r.suggestedCorrections].join('\n') : ''].filter(Boolean).join('\n\n');
  }
  async function send() {
    const text = question.trim();
    if (!text || request.current || !valid || offline || refreshing) return;
    const controller = new AbortController();
    request.current = controller;
    setError('');
    setPending(true);
    const timer = setTimeout(() => controller.abort('timeout'), 65000);
    try {
      const res = await fetch(task === 'continuity' ? '/api/audit' : '/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ userInput: text, reading, language: state.language || 'English' }),
      });
      const body = await res.json();
      if (!res.ok || body.blocked) {
        throw new Error(res.status === 429 ? 'quota' : res.status === 401 ? 'auth' : 'failed');
      }
      const result = task === 'continuity' ? audit(body) : feedback(body.structured);
      if (controller.signal.aborted || !result.trim()) return;
      const pair: ChatMessage[] = [
        { id: crypto.randomUUID(), role: 'user', content: text },
        { id: crypto.randomUUID(), role: 'assistant', content: result },
      ];
      setState(prev => ({ ...prev, chat_messages: [...prev.chat_messages.filter(m => m.id !== 'welcome'), ...pair].slice(-100) }));
      setQuestion('');
      setTask('ask');
      setChecked([]);
    } catch (e) {
      if (!controller.signal.aborted || controller.signal.reason === 'timeout') {
        const key = e instanceof Error && ['quota', 'auth'].includes(e.message) ? e.message : 'failed';
        setError(t(key));
      }
    } finally {
      clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }
  function stop() {
    request.current?.abort();
    request.current = null;
    setPending(false);
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); toast(t('copied'), 'success'); }
    catch { toast(a('copyFailedToast'), 'error'); }
  }
  async function clear() {
    if (await confirm({ title: a('clearConfirmTitle'), message: t('clearHint'), confirmLabel: a('clearConfirmLabel'), variant: 'danger' })) {
      updateField('chat_messages', []);
      setChecked(keys => keys.filter(key => key !== 'conversation'));
    }
  }
  const tabs = (
    <nav aria-label={t('sections')} className="reading-tabs">
      {(['talk', 'sources', 'memory'] as const).map(key => {
        const Icon = key === 'talk' ? MessageCircle : key === 'sources' ? BookOpen : NotebookPen;
        return <button key={key} type="button" aria-pressed={section === key} disabled={pending}
          onClick={() => setSection(key)}><Icon size={15}/>{t(key)}{key === 'sources' ? ' · ' + attached.length : ''}</button>;
      })}
    </nav>
  );
  const profile = <div className="reading-profile">
    <label>{t('tone')}<select value={book.tone} disabled={pending}
      onChange={e => updateField('assistantBook', { ...book, tone: e.target.value as Tone })}>
      {tones.map(key => <option key={key} value={key}>{t('toneName.' + key)}</option>)}
    </select></label>
    <p>{t('voice.' + book.tone)}</p>
  </div>;

  const context = <div className="reading-context">
    {section === 'memory'
      ? <Memory book={book} save={value => updateField('assistantBook', value)} draft={draft} setDraft={setDraft}/>
      : <SourceList choices={choices} checked={checked} choose={setChecked}/>}
  </div>;
  const chat = <div className="reading-chat">
    <div className="reading-local-toggle">
      <button type="button" aria-expanded={local} disabled={pending} onClick={() => setLocal(!local)}>
        <BookOpen size={15}/>{t(local ? 'closeLocal' : 'local')}
      </button>
    </div>
    {local ? <LocalReading choices={choices} checked={checked}/> : <>
    {messages.length > 0 ? <>
      <div className="reading-tools reading-history">
        <button type="button" onClick={() => copy(messages.map(m =>
          (m.role === 'user' ? a('youLabel') : a('assistantLabel')) + '\n' + m.content).join('\n\n'))}><Copy size={14}/>{a('copyAll')}</button>
        <button type="button" onClick={clear} disabled={pending}><Trash2 size={14}/>{a('clear')}</button>
      </div>
      <div className="reading-thread" ref={lastMessage} role="log" aria-label={t('talk')}>
        {messages.length > limit && <button type="button" onClick={() => setLimit(n => n + 12)}>
          {a('loadEarlier', { count: messages.length - limit })}</button>}
        {messages.slice(-limit).map(m => <article key={m.id} data-writer={m.role === 'user'}>
          <b className="small-caps">{m.role === 'user' ? a('youLabel') : a('assistantLabel')}</b>
          <pre>{m.content}</pre>
          <div className="reading-tools">
            <button type="button" onClick={() => copy(m.content)}><Copy size={14}/>{t('copy')}</button>
            <button type="button" disabled={pending || !!draft || book.notes.length >= noteLimit} onClick={() => {
              setDraft({ id: '', text: m.content.slice(0, noteLength), active: false });
              setSection('memory');
            }}><Bookmark size={14}/>{t('keep')}</button>
            <button type="button" disabled={pending} onClick={() =>
              updateField('chat_messages', messages.filter(msg => msg.id !== m.id))}>{t('dismiss')}</button>
          </div>
        </article>)}
      </div>
    </> : <div className="reading-welcome">
      <Feather size={27} strokeWidth={1.25}/>
      <h3>{t('welcome')}</h3>
      <p>{t('intro')}</p>
      <div className="reading-starters">
        {(['ideas', 'voice', 'continuity'] as const).map(mode => <button key={mode} type="button" disabled={pending}
          onClick={() => { setTask(mode); if (!question.trim() || ['ideas', 'voice', 'continuity'].some(k => t('prompt.' + k) === question)) setQuestion(t('prompt.' + mode)); questionField.current?.focus(); }}>
          {t('task.' + mode)}<ArrowUpRight size={13}/>
        </button>)}
      </div>
    </div>}
    <form className="reading-form" onSubmit={e => { e.preventDefault(); void send(); }}>
      <label>{t('help')}
        <select value={task} disabled={pending} onChange={e => setTask(e.target.value as Task)}>
          {tasks.map(key => <option value={key} key={key}>{t('task.' + key)}</option>)}
        </select>
      </label>
      {task === 'sample' && <p>{t('sampleHint')}</p>}
      {attached.some(c => c.key === 'passage') && <div className="reading-clip">
        <span>“{side?.selection?.slice(0, 8000)}”</span>
        <button type="button" aria-label={t('remove')} disabled={pending}
          onClick={() => setChecked(prev => prev.filter(k => k !== 'passage'))}><X size={15}/></button>
      </div>}
      <textarea ref={questionField} rows={3} aria-label={t('question')} disabled={pending} maxLength={4000} value={question}
        onChange={e => setQuestion(e.target.value)} placeholder={t('placeholder')}/>
      {!!active.length && <label className="reading-consent"><input type="checkbox" checked={includeNotes} disabled={pending}
        onChange={e => setIncludeNotes(e.target.checked)}/>{t('include', { count: active.length })}</label>}
      <ReadingPreview sources={sources} question={question}/>
      {!valid && <button className="reading-hint" type="button" onClick={() => setSection('sources')}>
        {t(needsEvidence ? 'evidence' : 'tooMuch')}</button>}
      {error && <p role="alert">{error}</p>}
      {offline && <p role="status" className="reading-hint">{t('offline')}</p>}
      <div className="reading-send">
        <span>{t('saved')}</span>
        {/* Keep distinct nodes. Reusing Stop as a submit button can cause the
            browser's default click action to immediately restart the request. */}
        {pending ? <button key="stop" type="button" className="f-button" onClick={e => { e.preventDefault(); stop(); }}><Square size={13}/>{t('stop')}</button> :
          <button key="send" type="submit" className="f-button primary" disabled={offline || !valid || refreshing || !question.trim()}>
            <Send size={15}/>{t('send')}</button>}
      </div>
    </form>
    </>}
  </div>;

  if (side) return <aside data-unsent={dirty} hidden={!visible} className="references reading-margin" aria-label={t('title')}>
    <div className="ref-heading"><h2>{t('short')}</h2>
      <button type="button" aria-label={t('close')} className="f-icon" onClick={side.close}><X size={18}/></button>
    </div>
    {tabs}
    <div className="ref-scroll" key={section}>
      {section === 'talk' ? <>{profile}{chat}</> : context}
      <Link className="index-link" href="/assistant">{t('full')}<ArrowUpRight size={14}/></Link>
    </div>
    <button type="button" className="f-button" onClick={side.close}><ArrowLeft size={15}/>{f('back')}</button>
  </aside>;

  return <section data-unsent={dirty} className="folio desk-page reading-room">
    <div className="desk-line">
      <div><span className="small-caps">{state.title}</span><h1>{t('title')}</h1></div>
      {chapter && <Link className="f-button" href={writeUrl(chapter.id)}><Feather size={16}/>{f('back')}</Link>}
    </div>
    <div className="reading-spread" data-section={section}>
      {tabs}
      <div className="reading-main">{chat}</div>
      <div className="reading-side">
        {profile}
        <div className="reading-switch">
          {(['sources', 'memory'] as const).map(key => <button type="button" key={key} disabled={pending}
            aria-pressed={key === 'memory' ? section === key : section !== 'memory'}
            onClick={() => setSection(key)}>{t(key)}{key === 'sources' ? ' · ' + attached.length : ''}</button>)}
        </div>
        <fieldset disabled={pending}>{context}</fieldset>
      </div>
    </div>
    <p className="story-hint" role="status">{f(saveStatus)}</p>
    <FlowAssistantSettings/>
  </section>;
}
