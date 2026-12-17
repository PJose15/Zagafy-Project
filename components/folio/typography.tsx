'use client';

import { useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { RotateCcw, X } from 'lucide-react';
import { defaults, faces, parseTypography, type Typography } from '@/lib/folio/typography';

const KEY = 'zagafy_typography';
function subscribe(listener: () => void) {
  window.addEventListener(KEY, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(KEY, listener);
    window.removeEventListener('storage', listener);
  };
}

function read() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export function useTypography() {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const [fallback, setFallback] = useState<Typography>();
  const prefs = useMemo(() => fallback ?? parseTypography(raw), [raw, fallback]);
  function change(patch: Partial<Typography>) {
    const next = { ...prefs, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(KEY));
      setFallback(undefined);
    } catch { setFallback(next); }
  }
  const style = {
    '--draft-face': faces[prefs.face],
    '--draft-size': prefs.size + 'px',
    '--draft-leading': prefs.leading,
    '--draft-width': prefs.width + 'ch',
  } as CSSProperties;
  return { prefs, change, style, temporary: !!fallback };
}

export function TypeSettings({ settings, flow = false }: {
  settings: ReturnType<typeof useTypography>; flow?: boolean;
}) {
  const t = useTranslations('writingRoom');
  const dialog = useRef<HTMLDialogElement>(null);
  const { prefs, change, temporary } = settings;
  return (
    <>
      <button type="button" className="f-icon type-button" aria-label={t('type')} title={t('type')}
        aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>Aa</button>
      <dialog ref={dialog} className="folio type-panel" aria-label={t('type')}
        onClick={e => { if (e.target === dialog.current) dialog.current?.close(); }}>
        <div>
          <div className="desk-line">
            <h2>{t('type')}</h2>
            <button type="button" className="f-icon" aria-label={t('close')} onClick={() => dialog.current?.close()}><X size={19}/></button>
          </div>
          <label>{t('face')}
            <select value={prefs.face} onChange={e => change({ face: e.target.value as Typography['face'] })}>
              <option value="folio">EB Garamond</option>
              <option value="georgia">Georgia</option>
              <option value="sans">DM Sans</option>
              <option value="typewriter">{t('typewriter')}</option>
            </select>
          </label>
          <p className="type-specimen">Aa Bb Cc · 123</p>
          {(['size', 'leading', 'width'] as const).map(key => {
            const [min, max, step] = { size: [16, 30, 1], leading: [1.3, 2.2, .05], width: [44, 88, 2] }[key];
            const value = key === 'width' ? t('chars', { count: prefs.width }) : prefs[key] + (key === 'size' ? ' px' : '');
            return <label key={key}>{t(key)}<span>{value}</span>
              <input type="range" aria-label={t(key)} aria-valuetext={value} min={min} max={max} step={step}
                value={prefs[key]} onChange={e => change({ [key]: e.target.valueAsNumber })} />
            </label>;
          })}
          <label><input type="checkbox" checked={prefs.check} onChange={e => change({ check: e.target.checked })} />{t('check')}</label>
          {!flow && <label><input type="checkbox" checked={prefs.caret} onChange={e => change({ caret: e.target.checked })} />{t('caret')}</label>}
          <button type="button" className="f-button" onClick={() => change(defaults)}><RotateCcw size={15}/>{t('restore')}</button>
          <p role="status">{t(temporary ? 'storage' : 'device')}</p>
        </div>
      </dialog>
    </>
  );
}
