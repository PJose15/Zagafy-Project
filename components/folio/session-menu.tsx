'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Coffee, Feather, RefreshCw, Volume2, X } from 'lucide-react';
import { usePractice } from '@/hooks/use-practice';
import { finishWriting, getLive, sounds, type Sound } from '@/lib/folio/practice';
import { playAmbience } from '@/lib/folio/ambience';

interface SessionProps {
  project: string;
  chapter: string;
  focus: boolean;
  ritual: boolean;
  changeFocus: (enabled: boolean) => void;
  canLeave: () => boolean;
  saveNow: () => Promise<void>;
}

function subscribe(listener: () => void) {
  window.addEventListener('zagafy:session-change', listener);
  return () => window.removeEventListener('zagafy:session-change', listener);
}

function SessionSummary({ project }: { project: string }) {
  const t = useTranslations('practice');
  const live = useSyncExternalStore(subscribe, getLive, () => null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  if (!live || live.project !== project) return null;
  const minutes = Math.max(0, Math.floor((now - live.start) / 60000));
  return <p className="session-summary">{minutes ? t('elapsed', { minutes }) : t('moment')}
    {' · '}{live.words ? t('added', { count: live.words }) : t('revisiting')}</p>;
}

const prompts = ['read', 'listen', 'nextMove'] as const;

export function SessionMenu({ project, chapter, focus, ritual, changeFocus, canLeave, saveNow }: SessionProps) {
  const t = useTranslations('practice');
  const router = useRouter();
  const { prefs, change, failed } = usePractice(project);
  const dialog = useRef<HTMLDialogElement>(null);
  const opened = useRef(false);
  const stop = useRef<(() => void) | undefined>(undefined);
  const [playing, setPlaying] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [prompt, setPrompt] = useState(0);
  const [note, setNote] = useState<string>();
  const [sound, setSound] = useState<Sound>('silent');
  const [volume, setVolume] = useState(25);
  const [focused, setFocused] = useState(false);

  const show = useCallback(() => {
    setOpen(true);
    setClosing(false);
    setSound(prefs.sound);
    setVolume(prefs.volume);
    setFocused(focus || (!opened.current && prefs.focus));
    setAudioError(false);
    dialog.current?.showModal();
    opened.current = true;
  }, [focus, prefs]);

  useEffect(() => {
    if (!ritual || opened.current) return;
    // Use the hydrated, per-book preferences. An ordinary bookmark never
    // opens this dialog and no URL can start playback.
    const frame = requestAnimationFrame(show);
    return () => cancelAnimationFrame(frame);
  }, [ritual, show]);

  useEffect(() => () => stop.current?.(), []);

  function silence() {
    stop.current?.();
    stop.current = undefined;
    setPlaying(false);
  }

  function begin() {
    if (!focus && focused && !canLeave()) return;
    silence();
    setAudioError(false);
    if (sound !== 'silent') {
      try {
        stop.current = playAmbience(sound, volume, () => { setPlaying(false); setAudioError(true); });
        setPlaying(true);
      } catch { setAudioError(true); return; }
    }
    if (!failed && !change({ sound, volume, focus: focused })) {
      silence();
      return;
    }
    dialog.current?.close();
    changeFocus(focused);
  }

  async function finish() {
    if (saving || !canLeave()) return;
    setSaving(true);
    setSaveError(false);
    try {
      await saveNow();
      if (!dialog.current?.open) return;
      if (note !== undefined && !change({ cue: note.trim(), chapter: note.trim() ? chapter : '' })) return;
      silence();
      finishWriting();
      dialog.current.close('desk');
      router.push('/');
    } catch { setSaveError(true); }
    finally { setSaving(false); }
  }

  return <>
    <button type="button" className="f-icon session-trigger" aria-label={t('session')} aria-haspopup="dialog"
      title={t('session')} onMouseDown={e => e.preventDefault()} onClick={show}>
      {playing ? <Volume2 size={18}/> : <Coffee size={18}/>}<span>{t('short')}</span>
    </button>
    <dialog ref={dialog} aria-labelledby="session-heading" className="folio session-panel"
      onCancel={e => { if (saving) e.preventDefault(); }}
      onClose={e => {
        setOpen(false);
        if (e.currentTarget.returnValue === 'desk') return;
        // Native dialog focus restoration can leave the selection inside the
        // toolbar even though the contenteditable is already the active element.
        const editor = document.getElementById('draft-text');
        const active = document.activeElement;
        if (active === document.body || active?.matches('.session-trigger') ||
            (active === editor && !editor?.contains(window.getSelection()?.focusNode ?? null))) {
          editor?.dispatchEvent(new Event('zagafy:resume'));
        }
      }}>
      <div className="desk-line">
        <div className="small-caps"><Feather size={16}/>{t('session')}</div>
        <button type="button" className="f-icon" aria-label={t('close')} disabled={saving}
          onClick={() => dialog.current?.close()}><X size={20}/></button>
      </div>
      <h2 id="session-heading">{t(closing ? 'next' : 'settle')}</h2>
      {open && !prefs.hideCounts && <SessionSummary project={project}/>}
      {closing ? <>
        <label className="session-note">{t('reminder')}
          <textarea maxLength={400} rows={4} placeholder={t('example')} readOnly={saving}
            value={note ?? prefs.cue} onChange={e => setNote(e.target.value)}/>
        </label>
        <p className="practice-caption">{t('private')}</p>
        {saveError && <p role="alert">{t('saveError')}</p>}
        <div className="desk-line session-actions">
          <button type="button" className="practice-link" disabled={saving} onClick={() => setClosing(false)}>{t('back')}</button>
          <button type="button" className="f-button primary" disabled={saving} onClick={finish}>{t('finish')}</button>
        </div>
      </> : <>
        <div className="invitation">
          <p aria-live="polite">{!prompt && prefs.cue && prefs.chapter === chapter ? prefs.cue : t(prompts[prompt])}</p>
          <button type="button" className="practice-link" onClick={() => setPrompt((prompt + 1) % prompts.length)}>
            <RefreshCw size={14}/>{t('another')}
          </button>
        </div>
        <div className="desk-line sound-options">
          <label>{t('sound')}
            <select value={sound} onChange={e => setSound(e.target.value as Sound)}>
              {sounds.map(option => <option key={option} value={option}>{t(option)}</option>)}
            </select>
          </label>
          {sound !== 'silent' && <label>{t('volume')} · {volume}%
            <input type="range" min={1} max={100} value={volume} onChange={e => setVolume(Number(e.target.value))}/>
          </label>}
        </div>
        <label className="session-focus"><input type="checkbox" checked={focused}
          onChange={e => setFocused(e.target.checked)}/>{t('focus')}</label>
        {playing && <button type="button" className="practice-link" onClick={() => {
          silence(); setSound('silent'); change({ sound: 'silent' });
        }}>{t('mute')}</button>}
        {audioError && <p role="alert">{t('audioError')}</p>}
        <div className="desk-line session-actions">
          <button type="button" className="practice-link" onClick={() => setClosing(true)}>{t('wrap')}</button>
          <button type="button" className="f-button primary" onClick={begin}>{t('begin')}</button>
        </div>
      </>}
      {failed && <p role="alert">{t('failed')}</p>}
    </dialog>
  </>;
}
