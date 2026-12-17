import { describe, expect, it } from 'vitest';
import type { WritingSession } from '@/lib/types/writing-session';
import { initialPractice, parsePractice, progress, weekFor } from '@/lib/folio/practice';
import { parsePreferences } from '@/lib/folio/preferences';

const now = new Date(2026, 2, 8, 17);
const session = (date: number, wordsAdded: number, seconds = 90) => {
  const start = new Date(2026, 2, date, 11);
  return { startedAt: start.toISOString(), endedAt: new Date(+start + seconds * 1000).toISOString(), wordsAdded } as WritingSession;
};

describe('a book’s writing practice', () => {
  it('keeps sound, achievements and goals optional, even with invalid preferences', () => {
    expect(parsePractice(null)).toEqual(initialPractice);
    expect(parsePractice('{')).toEqual(initialPractice);
    expect(parsePractice(JSON.stringify({ days: 8, minutes: -1, words: 0, sound: 'storm', volume: 101, goal: 'xp' })))
      .toEqual(initialPractice);
    expect(parsePreferences('{"achievements":"true"}').achievements).toBe(false);
    expect(parsePreferences('{"achievements":true}').achievements).toBe(true);
  });

  it('groups local dates from Monday through Sunday and separates adjacent weeks', () => {
    const sessions = [session(1, 300), session(2, 4), session(8, 0), session(9, 87)];
    const week = weekFor(sessions, now);
    expect(week.map(d => d.date.getDate())).toEqual([2, 3, 4, 5, 6, 7, 8]);
    expect(week[6]).toMatchObject({ key: '2026-03-08', count: 1, words: 0, revisions: 1 });
    expect(weekFor(sessions, now, 1)[6].words).toBe(300);
    expect(progress({ ...initialPractice, goal: 'days', days: 2 }, week, now)).toMatchObject({ value: 2, met: true });
  });

  it('counts distinct days and combines partial minutes without negative time or carried debt', () => {
    const week = weekFor([session(8, 6, 40), session(8, 8, 22), session(8, 0, -100), session(7, 90)], now);
    expect(progress({ ...initialPractice, goal: 'minutes' }, week, now).value).toBe(1);
    expect(progress({ ...initialPractice, goal: 'words' }, week, now).value).toBe(14);
    expect(progress({ ...initialPractice, goal: 'days' }, week, now).value).toBe(2);
    const prefs = { ...initialPractice, goal: 'words' as const, rest: '2026-03-08' };
    expect(progress(prefs, week, now)).toMatchObject({ resting: true, value: 14 });
    const tomorrow = new Date(2026, 2, 9);
    expect(progress(prefs, weekFor([], tomorrow), tomorrow)).toMatchObject({ resting: false, value: 0, target: 200 });
  });
});
