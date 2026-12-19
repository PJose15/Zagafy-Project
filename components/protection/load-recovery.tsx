'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { setActiveProjectId } from '@/lib/projects/active-project';
import { defaultState, type StoryState } from '@/lib/store';
import { db } from '@/lib/storage/dexie-db';
import { getSnapshot, listSnapshots } from '@/lib/snapshot';
import { downloadBook, rescues } from '@/lib/protection/rescue';
import { recoverAsBook } from '@/lib/protection/ledger';

export function LoadRecovery({ project, retry }: { project: string; retry: () => void }) {
  const t = useTranslations('protection');
  const [copies, setCopies] = useState<{ date: number; book: StoryState }[]>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const entries = rescues(project).map(item => ({ date: item.at, book: item.state }));
    async function load() {
      try {
        for (const meta of await listSnapshots(project)) {
          const copy = await getSnapshot(meta.id);
          if (copy) entries.push({ date: meta.createdAt, book: copy.payload });
        }
      } catch { /* Still allow download of the emergency journal. */ }
      setCopies(entries);
    }
    void load();
  }, [project]);

  async function recover(book: StoryState) {
    setBusy(true);
    try {
      const id = await recoverAsBook(book, defaultState);
      setActiveProjectId(id);
      window.location.reload();
    } catch { setError(true); setBusy(false); }
  }
  async function salvage() {
    try {
      const rows = await db.chapters.where('projectId').equals(project).toArray();
      if (!rows.length) throw new Error();
      downloadBook({ ...defaultState, chapters: rows.map(({ id, title, summary, content }) => ({ id, title, summary, content })) });
    } catch { setError(true); }
  }
  return <main className="folio desk-page vault">
    <h1>{t('unavailable')}</h1>
    <p role="alert">{t('safeRead')}</p>
    <div className="vault-actions">
      <button className="f-button" onClick={retry}>{t('retry')}</button>
      <button className="f-button" onClick={salvage}>{t('salvage')}</button>
    </div>
    {error && <p role="alert">{t('restoreFailed')}</p>}
    {copies.map(({ date, book }, i) => <div key={i} className="vault-actions">
      <span>{new Date(date).toLocaleString()}</span>
      <button className="f-button" onClick={() => downloadBook(book)}>{t('download')}</button>
      <button className="f-button primary" disabled={busy} onClick={() => recover(book)}>{t('asCopy')}</button>
    </div>)}
  </main>;
}
