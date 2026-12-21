'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight, Feather, Leaf } from 'lucide-react';
import { bounds, goals, progress, weekFor, type Goal, type Practice } from '@/lib/folio/practice';
import { formatDateKey } from '@/lib/gamification/date-utils';
import type { WritingSession } from '@/lib/types/writing-session';
import { useLocalDate, usePractice, useRecords } from '@/hooks/use-practice';
import { useWorkspaceSettings } from './preferences';

type JournalProps = { project: string; sessions: WritingSession[] };

function GoalLine({ prefs, sessions }: { prefs: Practice; sessions: WritingSession[] }) {
  const t = useTranslations('practice');
  const today = useLocalDate();
  const week = weekFor(sessions, today);
  const { value, target, met, resting } = progress(prefs, week, today);
  const wrote = week.some(d => d.key === formatDateKey(today) && d.count);
  const message = resting ? 'resting' : met ? 'met' : wrote ? 'wrote' : 'welcome';
  return <div className="pace-line">
    <p>{resting ? <Leaf size={16}/> : <Feather size={16}/>}{t(message)}</p>
    {target > 0 && !resting && <div>
      {t(`progress.${prefs.goal}`, { value, target })}
      <span aria-hidden="true"><i style={{ width: Math.min(100, value * 100 / target) + '%' }}/></span>
    </div>}
  </div>;
}

function Week({ sessions, compact = false }: { sessions: WritingSession[]; compact?: boolean }) {
  const t = useTranslations('practice');
  const locale = useLocale();
  const today = useLocalDate();
  const [ago, setAgo] = useState(0);
  const [picked, setPicked] = useState('');
  const week = weekFor(sessions, today, ago);
  const selected = week.find(d => d.key === picked);
  const period = selected ? [selected] : week;
  const sum = (key: 'ms' | 'count' | 'words' | 'revisions') => period.reduce((total, d) => total + d[key], 0);
  const duration = sum('ms');
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const label = (day: Date) => day.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' });
  const move = (step: number) => { setAgo(ago + step); setPicked(''); };
  return <>
    {!compact && <div className="desk-line week-dates">
      <button className="f-icon" aria-label={t('earlier')} onClick={() => move(1)}><ChevronLeft size={18}/></button>
      <span aria-live="polite">{date.formatRange(week[0].date, week[6].date)}</span>
      <button className="f-icon" aria-label={t('later')} disabled={!ago} onClick={() => move(-1)}><ChevronRight size={18}/></button>
    </div>}
    <div className="ink-week">
      {week.map(day => {
        const content = <>
          <span>{day.date.toLocaleDateString(locale, { weekday: 'short' })}</span>
          <strong>{day.date.getDate()}</strong>
          <i aria-hidden="true"/>
        </>;
        const attributes = {
          'aria-label': label(day.date) + (day.count ? ' · ' + t('visited') : ''),
          'aria-current': day.key === formatDateKey(today) ? 'date' as const : undefined,
          'data-ink': !!day.count,
        };
        return compact ? <div key={day.key} role="img" {...attributes}>{content}</div>
          : <button key={day.key} {...attributes} aria-pressed={day.key === picked}
            onClick={() => setPicked(picked === day.key ? '' : day.key)}>{content}</button>;
      })}
    </div>
    {!compact && <div aria-live="polite">
      <div className="desk-line week-detail">
        <span>{selected ? label(selected.date) : t('daysWritten', { count: week.filter(day => day.count).length })}</span>
        {selected && <button className="practice-link" onClick={() => setPicked('')}>{t('fullWeek')}</button>}
      </div>
      <dl className="writing-totals">
        <div><dt>{t('growth')}</dt><dd>{sum('words').toLocaleString(locale)}</dd></div>
        <div><dt>{t('time')}</dt><dd>{duration < 60000 && sum('count') ? '< 1' : Math.floor(duration / 60000).toLocaleString(locale)}</dd></div>
        <div><dt>{t('visits')}</dt><dd>{sum('count').toLocaleString(locale)}</dd></div>
      </dl>
      <p className="practice-caption">{sum('revisions') ? t('revised', { count: sum('revisions') }) : t('tracking')}</p>
    </div>}
  </>;
}

export function DeskWeek({ project }: { project: string }) {
  const t = useTranslations('practice');
  const { prefs } = usePractice(project);
  const sessions = useRecords(project);
  return <div className="week-sheet">
    <div className="desk-line"><h3>{t('week')}</h3>
      <Link href="/writing-map" className="practice-link">{t('map')} →</Link>
    </div>
    {!prefs.hideCounts && <>
      <Week sessions={sessions} compact />
      <GoalLine prefs={prefs} sessions={sessions}/>
    </>}
  </div>;
}

function GoalEditor({ project, sessions }: JournalProps) {
  const t = useTranslations('practice');
  const today = formatDateKey(useLocalDate());
  const { prefs, change, failed } = usePractice(project);
  const [goal, setGoal] = useState<Goal>(prefs.goal);
  const [saved, setSaved] = useState(false);
  const resting = prefs.rest === today;
  return <div className="week-sheet pace-editor" id="goals">
    <h2>{t('pace')}</h2>
    <p className="practice-caption">{t('choice')}</p>
    <form onChange={() => setSaved(false)} onSubmit={e => {
      e.preventDefault();
      const value = Number(new FormData(e.currentTarget).get('target'));
      setSaved(change(goal === 'open' ? { goal } : { goal, [goal]: value }));
    }}>
      <label>{t('goal')}
        <select value={goal} onChange={e => setGoal(e.target.value as Goal)}>
          {goals.map(option => <option key={option} value={option}>{t(`goals.${option}`)}</option>)}
        </select>
      </label>
      {goal !== 'open' && <label>{t('target')}<input key={goal} name="target" required type="number"
        min={1} max={bounds[goal]} step={1} defaultValue={prefs[goal]}/></label>}
      <button className="f-button primary" type="submit">{t('save')}</button>
    </form>
    <span role="status">{saved && t('saved')}</span>
    <GoalLine prefs={prefs} sessions={sessions}/>
    {(resting || prefs.goal !== 'open') && <button className="practice-link" onClick={() => change({ rest: resting ? '' : today })}>
      {t(resting ? 'resume' : 'rest')}
    </button>}
    {failed && <p role="alert">{t('failed')}</p>}
  </div>;
}

export function PracticeJournal({ project, sessions }: JournalProps) {
  const t = useTranslations('practice');
  const settings = useWorkspaceSettings();
  const { prefs, change, failed } = usePractice(project);
  return <>
    <div className="journal-grid">
      <div className="week-sheet">
        <h2>{t('week')}</h2>
        <Week sessions={sessions}/>
      </div>
      <GoalEditor key={project} project={project} sessions={sessions}/>
    </div>
    <div className="pace-options">
      <label><input type="checkbox" checked={prefs.hideCounts} onChange={e => change({ hideCounts: e.target.checked })}/>{t('quiet')}</label>
      <label><input type="checkbox" checked={settings.prefs.achievements} onChange={e => settings.change({ achievements: e.target.checked })}/>{t('scores')}</label>
      {failed && <p role="alert">{t('failed')}</p>}
      {settings.error && <p role="alert">{settings.error}</p>}
    </div>
  </>;
}
