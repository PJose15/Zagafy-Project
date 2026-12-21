'use client';

import { workspaceLocal } from '@/lib/storage/workspace-storage';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { NotebookPen } from 'lucide-react';
import { useStory } from '@/lib/store';
import { getPlainText } from '@/lib/editor/serialization';
import { recentChapters } from '@/lib/folio/bookmark';
import { useToolAction } from '@/hooks/use-tool-action';
import { NOTEBOOK } from '@/lib/protection/rescue';

interface Page {
  id: string; title: string; text: string; language: string; at: number;
}

function read(key: string): Page | null {
  try {
    const value = JSON.parse(workspaceLocal.getItem(key) || 'null');
    return value && typeof value.text === 'string' && typeof value.title === 'string' ? value : null;
  } catch { return null; }
}

export function OfflineNotebook() {
  const { projectId, state, restoreBook } = useStory();
  const key = NOTEBOOK + projectId;
  const t = useTranslations('protection');
  const locale = useLocale();
  const d = useTranslations('directory');
  const [page, setPage] = useState(() => read(key));
  const [chosen, setChosen] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const chapter = state.chapters.find(ch => ch.id === chosen) ?? recentChapters(state.chapters)[0];

  useEffect(() => {
    const refresh = () => setPage(read(key));
    window.addEventListener('storage', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [key]);

  useToolAction('offline', () => {
    const sheet = document.getElementById('notebook');
    if (sheet instanceof HTMLDetailsElement) {
      sheet.open = true;
      sheet.querySelector('summary')?.focus({ preventScroll: true });
      sheet.scrollIntoView({ block: 'start' });
    }
  });

  async function prepare() {
    if (!chapter || busy) return;
    setBusy(true); setMessage('');
    try {
      const registration = await navigator.serviceWorker.register('/zagafy-notebook.js');
      const worker = registration.installing ?? registration.waiting ?? registration.active;
      if (!worker) throw new Error();
      if (worker.state !== 'activated') await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(reject, 20000);
        worker.addEventListener('statechange', () => {
          if (worker.state === 'activated') { clearTimeout(timer); resolve(); }
          if (worker.state === 'redundant') { clearTimeout(timer); reject(); }
        });
      });
      if (!await caches.match('/offline.html')) throw new Error();
      if (workspaceLocal.getItem(key)) throw new Error();
      const copy = { id: chapter.id, title: chapter.title, text: getPlainText(chapter.content), language: locale, at: Date.now() };
      workspaceLocal.setItem(key, JSON.stringify(copy));
      setPage(copy);
    } catch { setMessage(t('notReady')); }
    finally { setBusy(false); }
  }

  async function bring() {
    if (!page || busy) return;
    const latest = read(key);
    if (JSON.stringify(page) !== JSON.stringify(latest)) { setPage(latest); setMessage(t('newer')); return; }
    setBusy(true);
    try {
      const copy = { id: crypto.randomUUID(), title: page.title + ' · ' + t('offline'), content: page.text, summary: '' };
      await restoreBook({ ...state, chapters: [...state.chapters, copy] });
      setMessage(t('notebookAdded'));
    } catch { setMessage(t('restoreFailed')); }
    finally { setBusy(false); }
  }

  return <details className="notebook" id="notebook" open={!!page}>
    <summary><NotebookPen size={19}/>{t('travelling')}</summary>
    <p>{t('travelText')}</p>
    {page ? <>
      <h3>{page.title}</h3><p className="practice-caption">{t('ready')}</p>
      <div className="vault-actions">
        <a className="f-button primary" href={'/offline.html?book=' + encodeURIComponent(projectId)}>{t('openNotebook')}</a>
        <button className="f-button" disabled={busy || !page.text.trim()} onClick={bring}>{t('bring')}</button>
        <button className="practice-link" disabled={busy} onClick={() => {
          if (!window.confirm(t('removeHint'))) return;
          try { workspaceLocal.removeItem(key); setPage(null); setMessage(''); }
          catch { setMessage(t('notReady')); }
        }}>{t('removeNotebook')}</button>
      </div>
    </> : chapter ? <div className="vault-actions">
      <select aria-label={t('notebookChapter')} value={chapter.id} onChange={e => setChosen(e.target.value)}>
        {state.chapters.map((ch, i) => <option key={ch.id} value={ch.id}>{i + 1}. {ch.title}</option>)}
      </select>
      <button className="f-button" onClick={prepare} disabled={busy}>{t('prepare')}</button>
    </div> : <Link className="practice-link" href="/write">{d('beforeOffline')} →</Link>}
    <div role="status">{message}</div>
  </details>;
}
