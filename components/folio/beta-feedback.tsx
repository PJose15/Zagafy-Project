'use client';

import { workspaceTab } from '@/lib/storage/workspace-storage';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Download, MessageSquareText, X } from 'lucide-react';
import {
  activities, emptyReport, issues, outcomes, readReport, recordAnswer, suggestedActivity,
  type Activity, type Answer, type Issue, type Report,
} from '@/lib/folio/beta';
import './beta-feedback.css';

const key = 'zagafy_author_beta_v1';

function loadSession() {
  try { return readReport(JSON.parse(workspaceTab.getItem(key) ?? 'null')); }
  catch { return null; }
}

// Loaded client-side only. Visiting a beta link enables a quiet control in
// this tab. No observation of the editor, draft, account or browsing history.
export function BetaFeedback() {
  const t = useTranslations('authorBeta');
  const path = usePathname();
  const requested = useSearchParams().get('beta') === '1';
  const [report, setReport] = useState<Report | null>(() => loadSession() ?? (requested ? emptyReport : null));
  const [activity, setActivity] = useState<Activity>('start');
  const [review, setReview] = useState(false);
  const [temporary, setTemporary] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const resume = useRef<HTMLElement | null>(null);
  const answer = report?.answers.find(row => row.activity === activity);

  function keep(next: Report) {
    setDownloaded(false);
    setReport(next);
    try {
      workspaceTab.setItem(key, JSON.stringify(next));
      setTemporary(false);
    } catch { setTemporary(true); }
  }

  useEffect(() => {
    if (!requested) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('beta');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    try {
      if (!workspaceTab.getItem(key)) workspaceTab.setItem(key, JSON.stringify(emptyReport));
    } catch { /* Saving the first response will indicate temporary storage. */ }
  }, [requested]);

  if (!report) return null;
  const total = report.answers.length;

  function show() {
    const active = document.activeElement;
    resume.current = active instanceof HTMLElement && active.id === 'draft-text' ? active : null;
    resume.current?.dispatchEvent(new Event('zagafy:pause'));
    setActivity(suggestedActivity(path));
    setReview(false);
    setDownloaded(false);
    dialog.current?.showModal();
    if (dialog.current) dialog.current.scrollTop = 0;
  }

  function close() {
    dialog.current?.close();
    resume.current?.dispatchEvent(new Event('zagafy:resume'));
    resume.current = null;
  }

  function leave() {
    if (total && !window.confirm(t('confirm'))) return;
    try { workspaceTab.removeItem(key); }
    catch { if (loadSession()) { setTemporary(true); return; } }
    close();
    setReport(null);
  }

  function save(row: Answer) {
    if (report) keep(recordAnswer(report, row));
  }

  function download() {
    const safe = readReport(report);
    if (!safe?.answers.length) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(safe, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.download = 'Zagafy-feedback.json';
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    setDownloaded(true);
  }

  return <>
    <button type="button" className="beta-trigger" aria-label={t('open')} aria-haspopup="dialog"
      title={t('open')} onMouseDown={e => e.preventDefault()} onClick={show}>
      <MessageSquareText size={18}/><span>Beta</span>
    </button>
    {createPortal(
      <dialog className="folio beta-sheet" data-sentry-block="" ref={dialog} aria-labelledby="author-beta-title"
        onCancel={e => { e.preventDefault(); close(); }}
        onClick={e => { if (e.target === dialog.current) close(); }}>
        <div>
          <div className="desk-line">
            <h2 id="author-beta-title">{t(review ? 'review' : 'title')}</h2>
            <button className="f-icon" aria-label={t('close')} onClick={close}><X size={20}/></button>
          </div>
          <p>{t(review ? 'reviewHint' : 'intro')}</p>
          {temporary && <p role="alert">{t('temporary')}</p>}
          {review ? <>
            <ul>{report.answers.map(row => <li key={row.activity}>
              <button className="practice-link" onClick={() => { setActivity(row.activity); setReview(false); }}>
                {t('activity.' + row.activity)} · {t('edit')}
              </button>
              <p>{t('outcome.' + row.outcome)} · {t('issue.' + row.issue)}</p>
              {row.comment && <blockquote>{row.comment}</blockquote>}
            </li>)}</ul>
            <div className="beta-actions">
              <button className="f-button primary" onClick={download}><Download size={17}/>{t('download')}</button>
              <button className="f-button" onClick={() => setReview(false)}>{t('back')}</button>
            </div>
            {downloaded && <p role="status">{t('downloaded')}</p>}
          </> : <>
            <label>{t('task')}
              <select value={activity} onChange={e => setActivity(e.target.value as Activity)}>
                {activities.map(id => <option key={id} value={id}>{t('activity.' + id)}</option>)}
              </select>
            </label>
            <fieldset>
              <legend>{t('how')}</legend>
              <div className="beta-choices">{outcomes.map(outcome => <button type="button" key={outcome}
                aria-pressed={answer?.outcome === outcome}
                onClick={() => save({ activity, outcome, issue: answer?.issue ?? 'none', comment: answer?.comment ?? '' })}>
                {t('outcome.' + outcome)}
              </button>)}</div>
            </fieldset>
            {answer && <>
              <label>{t('barrier')}
                <select value={answer.issue} onChange={e => save({ ...answer, issue: e.target.value as Issue })}>
                  {issues.map(id => <option key={id} value={id}>{t('issue.' + id)}</option>)}
                </select>
              </label>
              <label>{t('comment')}
                <textarea rows={3} maxLength={600} autoComplete="off" spellCheck={false} value={answer.comment}
                  aria-describedby="beta-private" onChange={e => save({ ...answer, comment: e.target.value })}/>
              </label>
              <p id="beta-private">{t('private')}</p>
              <button className="practice-link" onClick={() => keep({ ...report,
                answers: report.answers.filter(row => row.activity !== activity) })}>{t('remove')}</button>
            </>}
            <div className="beta-actions">
              <button className="f-button primary" onClick={close}>{t('close')}</button>
              <button className="f-button" disabled={!total}
                onClick={() => setReview(true)}>{t('reviewCount', { count: total })}</button>
            </div>
          </>}
          <button className="practice-link" onClick={leave}>{t('leave')}</button>
        </div>
      </dialog>, document.body)}
  </>;
}
