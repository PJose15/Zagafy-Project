'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Check, Pencil, Plus, Trash2, ArrowUpRight } from 'lucide-react';
import { useConfirm } from '@/components/confirm-dialog';
import { noteLength, noteLimit, type AssistantBook, type Note, type Source } from '@/lib/ai/reading';
import { type Choice } from '@/lib/ai/reading-sources';
import { normalize } from '@/lib/folio/story-index';

export function SourceList({ choices, checked, choose }: {
  choices: Choice[]; checked: string[]; choose: (keys: string[]) => void;
}) {
  const t = useTranslations('reading');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(20);
  const search = normalize(query);
  const rows = choices.filter(({ source: s }) => !search ||
    normalize([s.title, t('kind.' + s.kind), s.text].join(' ')).includes(search));
  const recommended = choices.filter(c => c.reason).map(c => c.key);
  return (
    <div className="reading-choices">
      <p>{t('sourceHint')}</p>
      <input type="search" aria-label={t('find')} placeholder={t('find')} value={query}
        onChange={e => { setQuery(e.target.value); setLimit(20); }}/>
      <div className="reading-tools">
        {recommended.length > 0 && <button type="button" onClick={() => choose(Array.from(new Set([...checked, ...recommended])))}>
          <Plus size={14}/>{t('recommended', { count: recommended.length })}</button>}
        {checked.length > 0 && <button type="button" onClick={() => choose([])}>{t('uncheck')}</button>}
      </div>
      {!rows.length && <p>{t('noSources')}</p>}
      {rows.slice(0, limit).map(({ key, source, reason, clipped }) => (
        <div key={key} className="reading-source">
          <label>
            <input type="checkbox" checked={checked.includes(key)} onChange={e =>
              choose(e.target.checked ? [...checked, key] : checked.filter(k => k !== key))}/>
            <span>{source.title || t('kind.' + source.kind)}
              <small>{[source.title && t('kind.' + source.kind), reason && t(reason),
                source.status !== 'reference' && t('status.' + source.status), clipped && t('clipped')].filter(Boolean).join(' · ')}</small>
            </span>
          </label>
          <details><summary>{t('inspect')}</summary><pre>{source.text}</pre></details>
        </div>
      ))}
      {limit < rows.length && <button type="button" onClick={() => setLimit(limit + 20)}>{t('more')}</button>}
    </div>
  );
}

export function Memory({ book, save, draft, setDraft }: {
  book: AssistantBook; save: (book: AssistantBook) => void;
  draft: Note | null; setDraft: (n: Note | null) => void;
}) {
  const t = useTranslations('reading');
  const common = useTranslations('common');
  const { confirm } = useConfirm();
  const notes = book.notes;
  const update = (note: Note) => save({ ...book, notes: notes.map(n => n.id === note.id ? note : n) });
  async function forget(note: Note) {
    if (await confirm({ title: t('forget'), message: t('forgetHint'), confirmLabel: common('delete'), variant: 'danger' })) {
      save({ ...book, notes: notes.filter(n => n.id !== note.id) });
    }
  }
  return (
    <div className="reading-memory">
      <p>{t('memoryHint')}</p>
      {draft ? <div className="reading-note">
        <label>{t('note')}
          <textarea rows={5} maxLength={noteLength} value={draft.text}
            onChange={e => setDraft({ ...draft, text: e.target.value })} placeholder={t('notePlaceholder')}/>
        </label>
        <label><input type="checkbox" checked={draft.active}
          onChange={e => setDraft({ ...draft, active: e.target.checked })}/>{t('always')}</label>
        <div className="reading-tools">
          <button type="button" disabled={!draft.text.trim()} onClick={() => {
            const note = { ...draft, text: draft.text.trim() };
            if (note.id) update(note);
            else save({ ...book, notes: [...notes, { ...note, id: crypto.randomUUID() }] });
            setDraft(null);
          }}><Check size={15}/>{t('saveNote')}</button>
          <button type="button" onClick={() => setDraft(null)}>{common('cancel')}</button>
        </div>
      </div> : notes.length < noteLimit ? <button type="button" className="f-button" onClick={() =>
        setDraft({ id: '', text: '', active: false })}><Plus size={16}/>{t('addNote')}</button> : <p>{t('limit')}</p>}
      {notes.map(note => <div key={note.id} className="reading-note">
        <pre>{note.text}</pre>
        <label><input type="checkbox" checked={note.active} disabled={!!draft}
          onChange={e => update({ ...note, active: e.target.checked })}/>{t('always')}</label>
        <div className="reading-tools">
          <button type="button" disabled={!!draft} onClick={() => setDraft(note)}><Pencil size={14}/>{t('edit')}</button>
          <button type="button" disabled={!!draft} onClick={() => forget(note)}><Trash2 size={14}/>{t('forget')}</button>
        </div>
      </div>)}
      <Link href="/assistant#flow-assistant">{t('flowTitle')}<ArrowUpRight size={14}/></Link>
    </div>
  );
}

export function ReadingPreview({ sources, question }: { sources: Source[]; question: string }) {
  const t = useTranslations('reading');
  return <details className="reading-preview">
    <summary>{t('preview', { count: sources.length })}</summary>
    <p>{t('privacy')}</p>
    {question && <pre>{question}</pre>}
    {sources.map((s, i) => <div key={i}>
      <b>S{i + 1} · {s.title || t('kind.' + s.kind)} · {t('status.' + s.status)}</b>
      <pre>{s.text}</pre>
    </div>)}
  </details>;
}
