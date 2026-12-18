'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CheckCheck, CloudOff, Loader, AlertTriangle } from 'lucide-react';
import { useStory } from '@/lib/store';

export function SaveMark({ compact = false }: { compact?: boolean }) {
  const { saveStatus, savedAt } = useStory();
  const t = useTranslations('folio');
  const p = useTranslations('protection');
  const locale = useLocale();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const refresh = () => setOffline(!navigator.onLine);
    refresh();
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    return () => {
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
    };
  }, []);
  const Icon = saveStatus === 'failed' ? AlertTriangle : saveStatus === 'saving' ? Loader : CheckCheck;
  const label = t(saveStatus || 'saved') + (offline ? ' · ' + p('offline') : '');
  const when = savedAt && saveStatus === 'saved' ? new Date(savedAt).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }) : '';
  return <span role="status" aria-label={label} title={label + (when ? ' · ' + when : '')} className="save-mark">
    {offline && <CloudOff size={15}/>}<Icon size={15}/>{!compact && <span>{label}{when && ' · ' + when}</span>}
  </span>;
}
