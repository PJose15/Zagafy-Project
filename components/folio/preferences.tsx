'use client';

import { workspaceLocal } from '@/lib/storage/workspace-storage';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { lightAt, parsePreferences, type Lighting, type Startup, type WorkspacePreferences } from '@/lib/folio/preferences';

const KEY = 'zagafy_workspace';
function subscribe(fn: () => void) {
  window.addEventListener('storage', fn);
  window.addEventListener(KEY, fn);
  return () => {
    window.removeEventListener('storage', fn);
    window.removeEventListener(KEY, fn);
  };
}

function snapshot() {
  try { return workspaceLocal.getItem(KEY); } catch { return null; }
}

export function useWorkspace() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  return useMemo(() => parsePreferences(raw), [raw]);
}

// Keep the shell mounted while lighting changes. Only a fresh entry through
// the root URL should consult startup preferences, never a link back to Desk.
export function WorkspaceController() {
  const router = useRouter();
  const entered = useRef(false);
  useEffect(() => {
    if (entered.current) return;
    entered.current = true;
    if (location.pathname !== '/' || location.search || location.hash) return;
    const { start } = parsePreferences(snapshot());
    if (start !== 'desk') router.replace(start === 'library' ? '/projects' : '/write');
  }, [router]);

  return <WorkspaceLighting />;
}

export function WorkspaceLighting() {
  const prefs = useWorkspace();
  useLayoutEffect(() => {
    const apply = () => { document.body.dataset.folio = lightAt(prefs, new Date()); };
    apply();
    const timer = setInterval(apply, 15000);
    document.addEventListener('visibilitychange', apply);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', apply);
      delete document.body.dataset.folio;
    };
  }, [prefs]);
  return null;
}

export function useWorkspaceSettings() {
  const t = useTranslations('folio');
  const prefs = useWorkspace();
  const [error, setError] = useState('');
  function change(patch: Partial<WorkspacePreferences>) {
    const next = { ...prefs, ...patch };
    if (!next.sunrise || !next.sunset || next.sunrise === next.sunset) {
      setError(t('timesError'));
      return;
    }
    try {
      workspaceLocal.setItem(KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(KEY));
      setError('');
    } catch { setError(t('failed')); }
  }
  return { prefs, change, error };
}

export function WorkspaceSettings() {
  const t = useTranslations('folio');
  const { prefs, change, error } = useWorkspaceSettings();
  return (
    <section id="workspace" className="folio prefs">
      <h2>{t('workspace')}</h2>
      <p>{t('device')}</p>
      <div className="options">
        <label>{t('startup')}
          <select value={prefs.start} onChange={e => change({ start: e.target.value as Startup })}>
            {(['desk', 'bookmark', 'library'] as const).map(k => <option key={k} value={k}>{t(k)}</option>)}
          </select>
        </label>
        <label>{t('lighting')}
          <select value={prefs.light} onChange={e => change({ light: e.target.value as Lighting })}>
            <option value="auto">{t('auto')}</option>
            <option value="day">Bindery</option>
            <option value="night">Lamplight</option>
          </select>
        </label>
        {prefs.light === 'auto' && <>
          <label>Bindery<input type="time" value={prefs.sunrise} onChange={e => change({ sunrise: e.target.value })} /></label>
          <label>Lamplight<input type="time" value={prefs.sunset} onChange={e => change({ sunset: e.target.value })} /></label>
        </>}
      </div>
      <label><input type="checkbox" checked={prefs.ritual} onChange={e => change({ ritual: e.target.checked })} /> {t('ritual')}</label>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function FlowAssistantSettings() {
  const { prefs, change, error } = useWorkspaceSettings();
  const ai = useTranslations('reading');
  return (
    <section className="prefs">
      <fieldset id="flow-assistant" className="reading-options">
        <legend>{ai('flowTitle')}</legend>
        <p>{ai('flowHint')}</p>
        {(['flowPrompts', 'closingPrompt', 'coachMemory'] as const).map(key => <label key={key}>
          <input type="checkbox" checked={prefs[key]} onChange={e => change({ [key]: e.target.checked })}/>
          {ai(key)}
        </label>)}
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
