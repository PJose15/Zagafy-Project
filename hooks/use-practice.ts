'use client';

import { workspaceLocal } from '@/lib/storage/workspace-storage';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { RECORDED, parsePractice, practiceKey, type Practice } from '@/lib/folio/practice';
import { readSessions, type WritingSession } from '@/lib/types/writing-session';

const CHANGED = 'zagafy:practice';
function subscribe(refresh: () => void) {
  window.addEventListener('storage', refresh);
  window.addEventListener(CHANGED, refresh);
  return () => {
    window.removeEventListener('storage', refresh);
    window.removeEventListener(CHANGED, refresh);
  };
}

export function usePractice(project: string) {
  const key = practiceKey(project);
  const read = () => {
    try { return workspaceLocal.getItem(key); } catch { return null; }
  };
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const prefs = useMemo(() => parsePractice(raw), [raw]);
  const [failed, setFailed] = useState(false);
  function change(patch: Partial<Practice>) {
    try {
      workspaceLocal.setItem(key, JSON.stringify({ ...parsePractice(read()), ...patch }));
      window.dispatchEvent(new Event(CHANGED));
      setFailed(false);
      return true;
    } catch { setFailed(true); return false; }
  }
  return { prefs, change, failed };
}

export function useRecords(project?: string) {
  const [records, setRecords] = useState<WritingSession[]>([]);
  useEffect(() => {
    let version = 0;
    const refresh = async () => {
      const request = ++version;
      const result = await readSessions(project ?? null);
      if (request === version) setRecords(result);
    };
    void refresh();
    window.addEventListener(RECORDED, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      version++;
      window.removeEventListener(RECORDED, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [project]);
  return useMemo(() => records.filter(s => !project || s.projectId === project)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)), [records, project]);
}

export function useLocalDate() {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setToday(day => day.toDateString() === now.toDateString() ? day : now);
    };
    const timer = setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return today;
}
