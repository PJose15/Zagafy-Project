'use client';

import { workspaceLocal } from '@/lib/storage/workspace-storage';
import { useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { RotateCcw, X } from 'lucide-react';
import { useToolAction } from '@/hooks/use-tool-action';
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
  try { return workspaceLocal.getItem(KEY); } catch { return null; }
}

export function useTypography() {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const [fallback, setFallback] = useState<Typography>();
  const prefs = useMemo(() => fallback ?? parseTypography(raw), [raw, fallback]);
  function change(patch: Partial<Typography>) {
    const next = { ...prefs, ...patch };
    try {
      workspaceLocal.setItem(KEY, JSON.stringify(next));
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
  const d = useTranslations('directory');
  const f = useTranslations('folio');
  function show() {
    if (!flow) document.getElementById('draft-text')?.dispatchEvent(new Event('zagafy:pause'));
    dialog.current?.showModal();
  }
  // A native close event can arrive after the writer has started typing.
  // Restore the bookmark in the same turn as dismissal, before that first key.
  function dismiss() {
    dialog.current?.close();
    if (!flow) document.getElementById('draft-text')?.dispatchEvent(new Event('zagafy:resume'));
  }
  useToolAction('type', show);
  return (
    <>
      <button type="button" className="f-icon type-button" aria-label={t('type')} title={t('type')}
        aria-haspopup="dialog" onMouseDown={event => { if (!flow) event.preventDefault(); }} onClick={show}>Aa</button>
      <dialog ref={dialog} className="folio type-panel" aria-label={t('type')}
        onCancel={e => { e.preventDefault(); dismiss(); }}
        onClick={e => { if (e.target === dialog.current) dismiss(); }}>
        <div>
          <div className="desk-line">
            <h2>{t('type')}</h2>
            <button type="button" className="f-icon" aria-label={t('close')} onClick={dismiss}><X size={19}/></button>
          </div>
          <label>{t('face')}
            <select value={prefs.face} onChange={e => change({ face: e.target.value as Typography['face'] })}>
              <option value="folio">EB Garamond</option>
              <option value="georgia">Georgia</option>
              <option value="sans">DM Sans</option>
              <option value="typewriter">{t('typewriter')}</option>
            </select>
          </label>
          <p className="type-specimen">{d('tip')}</p>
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
          {!flow && <details className="writing-shortcuts">
            <summary>{d('comfort')}</summary>
            <dl>
              <div><dt>{f('search')}</dt><dd><kbd>Ctrl / ⌘ K</kbd></dd></div>
              <div><dt>{t('focus')}</dt><dd><kbd>Ctrl / ⌘ ⇧ Enter</kbd></dd></div>
              <div><dt>{t('exit')}</dt><dd><kbd>Esc</kbd></dd></div>
              <div><dt>{f('save')}</dt><dd><kbd>Ctrl / ⌘ S</kbd></dd></div>
            </dl>
          </details>}
          <p role="status">{t(temporary ? 'storage' : 'device')}</p>
        </div>
      </dialog>
    </>
  );
}
