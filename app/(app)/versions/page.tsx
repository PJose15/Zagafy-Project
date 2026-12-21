'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Archive, ArrowLeft, BookMarked, Download, History, ShieldCheck, Trash2 } from 'lucide-react';
import { defaultState, useStory, type Chapter, type StoryState } from '@/lib/store';
import { getPlainText, wordCount } from '@/lib/editor/serialization';
import { bookmarkedChapter, writeUrl } from '@/lib/folio/bookmark';
import {
  AUTOMATIC_CAP, DEFAULT_SNAPSHOT_CAP, createSnapshot, deleteSnapshot, getSnapshot, listSnapshots,
  type SnapshotMetadata,
} from '@/lib/snapshot';
import { downloadBook, rescues, removeRescue, RESCUE_CHANGED } from '@/lib/protection/rescue';
import { prepareImport, validateBook } from '@/lib/protection/ledger';
import { useSync } from '@/lib/sync/sync-context';
import { CloudStatus } from '@/components/protection/cloud-status';
import { SaveMark } from '@/components/protection/save-mark';
import { OfflineNotebook } from '@/components/protection/offline-notebook';
import { FeatureErrorBoundary } from '@/components/antiquarian';

type Entry = SnapshotMetadata & { rescue?: StoryState };
type Action = 'chapter' | 'whole' | 'delete';

export default function VersionsPage() {
  const { projectId } = useStory();
  const t = useTranslations('protection');
  return <FeatureErrorBoundary title={t('title')}><HistoryPage key={projectId}/></FeatureErrorBoundary>;
}

function HistoryPage() {
  const { projectId, state, saveNow, restoreBook, savedAt } = useStory();
  const t = useTranslations('protection');
  const v = useTranslations('versions');
  const { status } = useSync();
  const refreshing = status === 'pulling' || status === 'pushing';
  const locale = useLocale();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState('');
  const [preview, setPreview] = useState<{ id: string; book: StoryState }>();
  const [chapter, setChapter] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<Action>('whole');
  const dialog = useRef<HTMLDialogElement>(null);
  const create = useRef<HTMLDialogElement>(null);
  const serial = useRef(0);
  const recent = bookmarkedChapter(state.chapters, projectId);
  const label = (item: Entry) => item.rescue ? t('interrupted') : item.kind ? t(item.kind) : item.name;
  const date = (time: number) => new Date(time).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'medium' });

  const refresh = useCallback(async () => {
    const request = ++serial.current;
    const drafts: Entry[] = rescues(projectId).map(({ key, at, state: book }) => ({
      id: key, storyId: projectId, name: '', description: '', createdAt: at, rescue: book,
      chapterCount: book.chapters?.length ?? 0, wordCount: 0,
    }));
    try {
      const stored = await listSnapshots(projectId);
      if (request === serial.current) setEntries([...drafts, ...stored]);
    } catch {
      setEntries(drafts);
      setError(t('unable'));
    }
  }, [projectId, t]);

  useEffect(() => {
    if (!refreshing) void refresh();
    window.addEventListener(RESCUE_CHANGED, refresh);
    return () => window.removeEventListener(RESCUE_CHANGED, refresh);
  }, [refresh, savedAt, refreshing]);

  const named = entries.filter(entry => !entry.rescue && !entry.kind);
  const list = filter === 'all' ? entries : filter === 'named' ? named : entries.filter(entry => entry.kind);
  const item = list.find(entry => entry.id === selected) ?? list[0];
  const book = item && item.id === preview?.id ? preview.book : undefined;
  // Follow the writer across versions, including versions from before the
  // chapter existed. Never silently switch a restore to a different chapter.
  const preferred = chapter || recent?.id;
  const older = preferred ? book?.chapters.find(ch => ch.id === preferred) : book?.chapters[0];
  const current = state.chapters.find(ch => ch.id === (preferred ?? older?.id));
  const back = current ?? recent ?? state.chapters[0];

  useEffect(() => {
    let cancelled = false;
    async function read() {
      if (!item) return;
      try {
        const snap = item.rescue ? undefined : await getSnapshot(item.id);
        const payload = item.rescue ?? (snap?.storyId === projectId && snap.payload);
        if (!payload) throw new Error();
        validateBook(payload);
        if (cancelled) return;
        setPreview({ id: item.id, book: { ...defaultState, ...payload } });
      } catch { if (!cancelled) setError(t('unable')); }
    }
    void read();
    return () => { cancelled = true; };
  }, [item, projectId, t]);

  async function save(form: HTMLFormElement) {
    const fields = new FormData(form);
    setBusy(true); setError(''); setNotice('');
    try {
      await saveNow();
      const saved = await createSnapshot(state, {
        storyId: projectId,
        name: String(fields.get('name')).trim() || v('snapDefaultName', { date: date(Date.now()) }),
        description: String(fields.get('description')),
      });
      await refresh();
      setFilter('all'); setSelected(saved.id); setNotice(t('saved'));
      form.reset();
    } catch { setError(t('unable')); }
    finally { setBusy(false); create.current?.close(); }
  }

  function ask(next: Action) {
    setAction(next);
    setError(''); setNotice('');
    dialog.current?.showModal();
  }

  async function confirm() {
    if (!item || !book || busy) return;
    setBusy(true);
    try {
      if (item.rescue) {
        const draft = rescues(projectId).find(d => d.key === item.id);
        if (!draft || draft.at !== item.createdAt) throw new Error();
      } else if ((await getSnapshot(item.id))?.storyId !== projectId) throw new Error();
      if (action === 'delete') {
        if (item.rescue) removeRescue(item.id);
        else await deleteSnapshot(item.id);
        setSelected('');
        setNotice(t('deleted'));
      } else {
        let target = book;
        if (action === 'chapter') {
          if (!older) throw new Error();
          const chapters = [...state.chapters];
          // Keep current chapter notes and pins on a text-only recovery.
          if (current) chapters[chapters.indexOf(current)] = { ...current, content: older.content };
          else chapters.splice(book.chapters.indexOf(older), 0, older);
          target = { ...state, chapters };
        }
        // A removed cloud chapter needs a new ID. Keep the original receipt
        // so reconnecting devices cannot resurrect the old revision.
        const prepared = await prepareImport(target, projectId);
        await restoreBook(prepared);
        const index = target.chapters.findIndex(ch => ch.id === older?.id);
        setChapter(prepared.chapters[index]?.id ?? '');
        if (item.rescue && action === 'whole') removeRescue(item.id);
        setFilter('all'); setSelected(''); setNotice(t('restored'));
      }
      await refresh();
    } catch { setError(t(action === 'delete' ? 'unable' : 'restoreFailed')); }
    finally { dialog.current?.close(); setBusy(false); }
  }

  const prose = (ch?: Chapter) => ch ? getPlainText(ch.content) || t('noText') : t('absent');
  const counts = (s: StoryState) => [s.chapters.length, s.chapters.reduce((sum, ch) => sum + wordCount(ch.content), 0),
    s.characters.length, s.world_bible.length];

  const priorCounts = book ? counts(book) : [];
  const currentCounts = counts(state);

  return <div className="folio desk-page vault">
    <div className="desk-line">
      <Link className="practice-link" href={back ? writeUrl(back.id) : '/'}><ArrowLeft size={15}/>{t('back')}</Link>
      <SaveMark/>
    </div>
    <header className="desk-line">
      <div><div className="small-caps">{state.title}</div><h1>{t('title')}</h1></div>
      <div className="vault-actions">
        <button className="f-button" onClick={() => downloadBook(state)}><Download size={17}/>{t('download')}</button>
        <button className="f-button primary" onClick={() => create.current?.showModal()}><BookMarked size={17}/>{t('create')}</button>
      </div>
    </header>
    <section className="vault-note">
      <ShieldCheck size={25}/><div><p>{t('intro')}</p><Link className="practice-link" href="/settings#restore-file">{t('import')} →</Link></div>
    </section>
    <CloudStatus/>
    <div className="vault-status" role="status">{notice}</div>
    {error && <p role="alert">{error}</p>}
    <div className="history-grid" id="recovery">
      <section>
        <h2>{t('versions')}</h2>
        <div className="history-filter" role="group" aria-label={t('filter')}>
          {(['all', 'named', 'auto'] as const).map(f => <button key={f} aria-pressed={filter === f}
            onClick={() => { setFilter(f); setSelected(''); setError(''); }}>{t(f)}</button>)}
        </div>
        <div className="history-list">
          {!list.length && <p className="practice-caption">{t('empty')}</p>}
          {list.map(entry => <button type="button" key={entry.id} aria-pressed={item?.id === entry.id}
            onClick={() => { setSelected(entry.id); setError(''); setNotice(''); }}>
            {entry.kind ? <History size={18}/> : entry.rescue ? <Archive size={18}/> : <BookMarked size={18}/>}
            <span><strong>{label(entry)}</strong><small>{date(entry.createdAt)}</small>
              {!entry.rescue && <small>{t('difference', { chapters: entry.chapterCount, words: entry.wordCount })}</small>}
            </span>
          </button>)}
        </div>
      </section>
      <section className="history-page" aria-label={t('preview')}>
        {book && item ? <>
          <div className="desk-line">
            <div><span className="small-caps">{date(item.createdAt)}</span>
              <h2>{label(item)}</h2></div>
            <div className="vault-actions">
              <button className="f-icon" aria-label={t('download') + ' · ' + label(item)} title={t('download')} onClick={() => downloadBook(book)}><Download size={18}/></button>
              <button className="f-icon" aria-label={t('delete')} title={t('delete')} onClick={() => ask('delete')}><Trash2 size={17}/></button>
            </div>
          </div>
          {item.description && <p>{item.description}</p>}
          <dl className="change-list" aria-label={t('previewChange')}>
            {(['chapters', 'words', 'people', 'bible'] as const).map((key, i) => {
              const value = priorCounts[i], delta = value - currentCounts[i];
              return <div key={key}><dt>{t(key)}</dt><dd>{value.toLocaleString(locale)}
                {delta !== 0 && <em> ({delta > 0 ? '+' : ''}{delta.toLocaleString(locale)})</em>}</dd></div>;
            })}
          </dl>
          {book.chapters.length > 0 ? <>
            <select aria-label={t('select')} value={older?.id ?? ''} onChange={e => setChapter(e.target.value)}>
              {!older && <option value="" disabled>{current?.title} · {t('missingThen')}</option>}
              {book.chapters.map((ch, index) => <option key={ch.id} value={ch.id}>{index + 1}. {ch.title}</option>)}
            </select>
            <div className="compare-pages">
              <div><h3>{t('then')}</h3><p tabIndex={0}>{older ? prose(older) : t('missingThen')}</p></div>
              <div><h3>{t('now')}</h3><p tabIndex={0}>{prose(current)}</p></div>
            </div>
          </> : <p>{t('noChapters')}</p>}
          <div className="vault-actions">
            {older && <button className="f-button primary" disabled={current?.content === older.content} onClick={() => ask('chapter')}>{t('chapter')}</button>}
            <button className="f-button" onClick={() => ask('whole')}>{t('whole')}</button>
          </div>
          <p className="practice-caption">{t('restoreHint')}</p>
        </> : <div className="history-empty"><Archive size={36}/><h2>{item ? v('loading') : t('preview')}</h2>
          <p className="practice-caption">{t('retention', { manual: DEFAULT_SNAPSHOT_CAP, auto: AUTOMATIC_CAP })}</p></div>}
      </section>
    </div>
    {entries.length > 0 && <p className="practice-caption">{t('retention', { manual: DEFAULT_SNAPSHOT_CAP, auto: AUTOMATIC_CAP })}</p>}
    <OfflineNotebook/>
    <dialog className="folio session-panel" ref={create} aria-label={t('create')} onCancel={e => { if (busy) e.preventDefault(); }}>
      <form onSubmit={e => { e.preventDefault(); void save(e.currentTarget); }}>
        <h2>{t('create')}</h2>
        <label>{t('name')}<input name="name" maxLength={160} placeholder={t('nameHint')}/></label>
        <label>{t('description')}<textarea name="description" maxLength={800} rows={3}/></label>
        {named.length >= DEFAULT_SNAPSHOT_CAP && <p>{t('prune')}</p>}
        <div className="desk-line session-actions">
          <button type="button" className="practice-link" disabled={busy} onClick={() => create.current?.close()}>{t('cancel')}</button>
          <button className="f-button primary" disabled={busy}>{t('save')}</button>
        </div>
      </form>
    </dialog>
    <dialog className="folio session-panel" ref={dialog} aria-label={t(action)} onCancel={e => { if (busy) e.preventDefault(); }}>
      <h2>{t(action)}</h2>
      <p>{action === 'chapter' ? t('chapterHint', { title: older?.title ?? '' }) : t(action === 'whole' ? 'bookHint' : 'deleteHint')}</p>
      {action !== 'delete' && <p>{t('restoreHint')}</p>}
      <div className="desk-line session-actions">
        <button className="practice-link" disabled={busy} onClick={() => dialog.current?.close()}>{t('cancel')}</button>
        <button className="f-button primary" disabled={busy} onClick={confirm}>{t(action)}</button>
      </div>
    </dialog>
  </div>;
}
