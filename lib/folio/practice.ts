import { formatDateKey } from '@/lib/gamification/date-utils';
import type { WritingSession } from '@/lib/types/writing-session';

export const goals = ['open', 'words', 'minutes', 'days'] as const;
export type Goal = typeof goals[number];
export const bounds = { words: 100000, minutes: 1440, days: 7 };
export const sounds = ['silent', 'rain', 'shore'] as const;
export type Sound = typeof sounds[number];

export interface Practice {
  goal: Goal;
  words: number;
  minutes: number;
  days: number;
  rest: string;
  focus: boolean;
  hideCounts: boolean;
  sound: Sound;
  volume: number;
  cue: string;
  chapter: string;
}

export const initialPractice: Practice = {
  goal: 'open', words: 200, minutes: 15, days: 3, rest: '', focus: false, hideCounts: false,
  sound: 'silent', volume: 25, cue: '', chapter: '',
};

export const practiceKey = (project: string) => 'zagafy_practice:' + project;
export function parsePractice(raw: string | null): Practice {
  try {
    const v = JSON.parse(raw ?? 'null');
    if (!v || typeof v !== 'object') return initialPractice;
    const number = (key: keyof typeof bounds | 'volume', limit: number) =>
      Number.isInteger(v[key]) && v[key] >= 1 && v[key] <= limit ? v[key] : initialPractice[key];
    return {
      goal: goals.includes(v.goal) ? v.goal : 'open',
      words: number('words', bounds.words), minutes: number('minutes', bounds.minutes), days: number('days', bounds.days),
      rest: typeof v.rest === 'string' ? v.rest : '', focus: v.focus === true, hideCounts: v.hideCounts === true,
      sound: sounds.includes(v.sound) ? v.sound : 'silent', volume: number('volume', 100),
      cue: typeof v.cue === 'string' ? v.cue.slice(0, 400) : '',
      chapter: typeof v.chapter === 'string' ? v.chapter : '',
    };
  } catch { return initialPractice; }
}

export interface Day {
  key: string; date: Date; count: number; words: number; ms: number; revisions: number;
}

export function weekFor(sessions: WritingSession[], now: Date, weeksAgo = 0): Day[] {
  // Work in local calendar days. Adding 24h would skip/repeat dates across DST.
  const monday = now.getDate() - ((now.getDay() + 6) % 7) - weeksAgo * 7;
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), monday + i, 12);
    return { key: formatDateKey(date), date, count: 0, words: 0, ms: 0, revisions: 0 };
  });
  const byKey = new Map(days.map(day => [day.key, day]));
  for (const session of sessions) {
    const start = new Date(session.startedAt);
    const day = byKey.get(formatDateKey(start));
    if (!day) continue;
    day.count++;
    const duration = Date.parse(session.endedAt) - start.getTime();
    if (Number.isFinite(duration)) day.ms += Math.max(0, duration);
    day.words += Math.max(0, session.wordsAdded);
    if (session.wordsAdded <= 0) day.revisions++;
  }
  return days;
}

export function progress(prefs: Practice, week: Day[], now: Date) {
  const today = week.find(d => d.key === formatDateKey(now));
  const { goal } = prefs;
  const target = goal === 'open' ? 0 : prefs[goal];
  const value = goal === 'days' ? week.filter(d => d.count).length
    : goal === 'words' ? today?.words ?? 0 : Math.floor((today?.ms ?? 0) / 60000);
  return { value, target, met: target > 0 && value >= target, resting: prefs.rest === formatDateKey(now) };
}

export const EDIT = 'zagafy:prose-edited';
export const FINISH = 'zagafy:end-writing';
export const RECORDED = 'zagafy:session-recorded';
export const finishWriting = () => window.dispatchEvent(new Event(FINISH));
export function recordEdit(projectId: string, before: string, after: string) {
  if (before === after) return;
  const count = (s: string) => s.trim() ? s.trim().split(/\s+/).length : 0;
  // Only a count crosses the event boundary. Book changes, restored backups
  // and AI replies are not writing activity.
  window.dispatchEvent(new CustomEvent(EDIT, { detail: { projectId, delta: count(after) - count(before) } }));
}

export interface LiveSession { id: string; project: string; start: number; words: number }
let live: LiveSession | null = null;
export const getLive = () => live;
export function setLive(value: LiveSession | null) {
  live = value;
  window.dispatchEvent(new Event('zagafy:session-change'));
}
