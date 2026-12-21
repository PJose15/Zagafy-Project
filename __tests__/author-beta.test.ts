import { describe, expect, it } from 'vitest';
import { emptyReport, readReport, recordAnswer } from '@/lib/folio/beta';
import { buildLexicalStateFromText, readingExcerpt } from '@/lib/editor/serialization';

describe('voluntary beta answers', () => {
  const row = { activity: 'comfort', outcome: 'help', issue: 'find', comment: 'I got lost.' } as const;
  it('exports only the current answer and strips foreign fields', () => {
    const prior = recordAnswer(emptyReport, row);
    const report = recordAnswer(prior, { ...row, comment: 'Found the menu.' });
    expect(prior.answers[0].comment).toBe('I got lost.');
    expect(report.answers).toHaveLength(1);
    const loaded = readReport({ ...report, title: 'Private book', id: 'user',
      answers: [{ ...report.answers[0], chapter: 'Private prose' }] });
    expect(loaded).toEqual(report);
  });
  it('rejects corrupt, repeated or unknown answers', () => {
    expect(readReport(null)).toBeNull();
    for (const answers of [[row, row], [null], [{ ...row, activity: '/unsafe' }], [{ ...row, comment: 'x'.repeat(601) }]]) {
      expect(readReport({ ...emptyReport, answers })).toBeNull();
    }
  });
});

describe('bookmarked passages', () => {
  it('shows the paragraph under revision, including imported prose', () => {
    const prose = 'One.\nTwo.\n\nThree.';
    for (const text of [prose, JSON.stringify(buildLexicalStateFromText(prose))]) {
      expect(readingExcerpt(text, { path: [1, 0], offset: 2 })).toBe('Two.');
      expect(readingExcerpt(text, { path: [2], offset: 0 })).toBe('Two.');
      expect(readingExcerpt(text, { path: [99], offset: 1 })).toContain('Three.');
    }
    expect(readingExcerpt('', { path: [1], offset: 0 })).toBe('');
  });
  it('centers the excerpt near a styled run and handles long unspaced prose', () => {
    const children = [
      { type: 'text', text: 'The boat passed. '.repeat(50) },
      { type: 'text', text: 'A blue letter', format: 1 },
      { type: 'text', text: ' waited for her. '.repeat(50) },
    ];
    const content = JSON.stringify({ root: { type: 'root', children: [{ type: 'paragraph', children }] } });
    const passage = readingExcerpt(content, { path: [0, 1], offset: 6 });
    expect(passage).toContain('A blue letter');
    expect(passage.length).toBeLessThan(128);
    expect(readingExcerpt('家'.repeat(200) + '橋' + '家'.repeat(200), { path: [0, 0], offset: 200 })).toContain('橋');
  });
});
