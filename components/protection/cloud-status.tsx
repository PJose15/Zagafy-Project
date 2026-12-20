'use client';

import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSync } from '@/lib/sync/sync-context';
import { db } from '@/lib/storage/dexie-db';
import { useStory } from '@/lib/store';

type Progress = 'checking' | 'removed' | 'pending' | 'clear' | 'localOnly' | 'unknown';

export function CloudStatus() {
  const { enabled, status, syncNow } = useSync();
  const { projectId, saveNow, saveStatus } = useStory();
  const t = useTranslations('protection.cloud');
  const [progress, setProgress] = useState<Progress>('checking');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const sub = liveQuery(async (): Promise<Progress> => db.transaction('r', db.syncMeta, db.syncQueue, async () => {
      const meta = await db.syncMeta.get(projectId);
      if (meta?.serverDeletedAt) return 'removed';
      if (await db.syncQueue.where('projectId').equals(projectId).count()) return 'pending';
      return meta?.lastPushedAt || meta?.lastPulledAt ? 'clear' : 'localOnly';
    })).subscribe({ next: setProgress, error: () => setProgress('unknown') });
    return () => sub.unsubscribe();
  }, [enabled, projectId]);

  if (!enabled) return null;
  const syncing = busy || status === 'pushing' || status === 'pulling';
  const offline = status === 'offline';
  const removed = progress === 'removed';
  const message = removed ? 'removed' : saveStatus === 'failed' || failed ? 'saveFailed' :
    offline ? 'offline' : syncing ? 'checking' : status === 'error' ? 'error' :
    status === 'conflict' ? 'conflict' : saveStatus === 'saving' ? 'pending' : progress;
  const Icon = offline || removed ? CloudOff : Cloud;

  async function retry() {
    setBusy(true);
    setFailed(false);
    try {
      await saveNow();
      await syncNow();
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }

  return <section className="vault-note cloud-status" aria-label={t('title')}>
    <Icon aria-hidden size={23}/>
    <div><strong>{t('title')}</strong><p role="status">{t(message)}</p></div>
    {!removed && <button type="button" className="f-button" disabled={syncing || offline} onClick={retry}>
      <RefreshCw aria-hidden size={16}/>{t('syncNow')}
    </button>}
  </section>;
}
