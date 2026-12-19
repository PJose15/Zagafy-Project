import { describe, expect, it } from 'vitest';
import { bookmarks, forgetBook, recentChapters, remember, writeUrl } from '@/lib/folio/bookmark';
import { defaults, lightAt, parsePreferences } from '@/lib/folio/preferences';

describe('Writing desk', () => {
  it('defaults to the desk and respects both local boundaries', () => {
    expect(parsePreferences(null).start).toBe('desk');
    const at = (h: number, m = 0) => lightAt(defaults, new Date(2026, 11, 1, h, m));
    expect([at(6, 59), at(7), at(18, 59), at(19)]).toEqual(['night', 'day', 'day', 'night']);
  });

  it('supports shifts over midnight and manual overrides', () => {
    const prefs = parsePreferences('{"start":"bookmark","sunrise":"22:30","sunset":"02:00"}');
    const late = new Date(2026, 11, 1, 0, 30);
    expect(lightAt(prefs, late)).toBe('day');
    expect(lightAt(prefs, new Date(2026, 11, 1, 2))).toBe('night');
    expect(lightAt({ ...prefs, light: 'night' }, late)).toBe('night');
  });

  it('rejects corrupt, unsafe or ambiguous startup settings', () => {
    expect(parsePreferences('null')).toEqual(defaults);
    expect(parsePreferences('{"start":"https://example.org","sunrise":"33:00"}')).toEqual(defaults);
    expect(parsePreferences('{"sunrise":"02:00","sunset":"02:00"}')).toEqual(defaults);
  });
});

describe('Project bookmarks', () => {
  it('resumes the last visited passage even after a reorder, skipping deleted chapters', () => {
    const chapters = [{ id: 'one' }, { id: 'two' }, { id: 'three' }];
    remember('two', 'first');
    remember('one', 'first', { path: [1, 2], offset: 8 });
    remember('one', 'first');
    remember('erased', 'first');
    remember('three', 'second');
    expect(recentChapters(chapters, bookmarks('first'))).toEqual([chapters[0], chapters[1], chapters[2]]);
    expect(bookmarks('first')[1]).toEqual({ id: 'one', path: [1, 2], offset: 8 });
    expect(bookmarks('second')).toEqual([{ id: 'three' }]);
    forgetBook('first');
    expect(bookmarks('first')).toEqual([]);
    forgetBook('second');
  });

  it('handles damaged storage, blank books and special characters in imported ids', () => {
    localStorage.setItem('zagafy_bookmarks:damaged', '{"id":false}');
    expect(bookmarks('damaged')).toEqual([]);
    expect(recentChapters([], [{ id: 'old' }])).toEqual([]);
    expect(writeUrl('c#1 & ?')).toBe('/write?chapter=c%231%20%26%20%3F');
    forgetBook('damaged');
  });
});
