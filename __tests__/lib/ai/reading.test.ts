import { describe, it, expect } from 'vitest';
import { defaultState, type StoryState } from '@/lib/store';
import { entryKey } from '@/lib/folio/story-index';
import { readingSources } from '@/lib/ai/reading-sources';
import { validReading, isAssistantBook, readingText, passageLimit, type Reading } from '@/lib/ai/reading';
import { readingPrompt } from '@/lib/prompts/reading';
import { measurePassage } from '@/lib/ai/local-reading';

const reading: Reading = { task: 'voice', tone: 'reader', sources: [{ kind: 'passage', title: '', status: 'reference', text: 'Private.' }] };

describe('author-selected readings', () => {
  it('keeps the question and sources out of the system prompt and changes feedback by tone', () => {
    const prompt = readingPrompt('English', reading);
    expect(prompt).toContain('first reader');
    expect(prompt).not.toContain('Private.');
    expect(prompt).toContain('feedback only');
    expect(readingPrompt('Spanish', { ...reading, tone: 'editor' })).toContain('precise editor');
    expect(readingPrompt('English', { ...reading, tone: 'coach' })).toContain('open question');
    expect(JSON.parse(readingText(reading))).toEqual([{ ...reading.sources[0], id: 'S1' }]);
  });

  it('requires evidence beyond the passage and bounds context before quota checks', () => {
    expect(validReading(reading)).toBe(true);
    expect(validReading({ ...reading, task: 'continuity' })).toBe(false);
    expect(validReading({ ...reading, sources: Array(25).fill(reading.sources[0]) })).toBe(false);
    expect(validReading({ ...reading, tone: 'tell the author what to do' })).toBe(false);
    expect(validReading({ ...reading, sources: [{ ...reading.sources[0], status: 'discarded' }] })).toBe(false);
  });

  it('suggests one-hop connections and respects discarded people, private prose and manual chronology', () => {
    const book: StoryState = { ...defaultState,
      chapters: [{ id: 'ch', title: 'One', content: 'Outside selection.', summary: '', storyRefs: [entryKey('event', 'first')] }],
      characters: ['Mara', 'Missing'].map((name, n) => ({ id: name, role: '', name, description: '', relationships: '',
        canonStatus: n ? 'discarded' : 'confirmed', dynamicRelationships: [{ targetId: 'Missing', trustLevel: 0, tensionLevel: 0, dynamics: 'Secret' }] })),
      world_bible: [{ title: 'The archive', id: 'b', category: 'history', content: 'Tides', canonStatus: 'flexible', source: 'user-written', lastUpdated: '' }],
      story_connections: [[entryKey('event', 'first'), entryKey('lore', 'b')]],
      timeline_events: [{ id: 'first', date: 'Winter', description: 'Out', impact: '' }, { id: 'next', date: 'Autumn', description: 'Home', impact: '' }],
    };
    const list = readingSources(book, book.chapters[0], 'Mara');
    expect(list.find(c => c.source.kind === 'character')?.reason).toBe('mentioned');
    expect(list.find(c => c.source.kind === 'lore')?.reason).toBe('linked');
    expect(list.find(c => c.source.title === 'Out')?.source.text).toContain('Order 1');
    expect(list.find(c => c.source.title === 'Home')?.source.text).toContain('Order 2');
    expect(list.find(c => c.source.kind === 'passage')?.source.text).toBe('Mara');
    expect(JSON.stringify(list)).not.toMatch(/Missing|Secret/);
    expect(readingSources(book, undefined, 'a'.repeat(passageLimit + 4)).find(c => c.key === 'passage')?.clipped).toBe(true);
  });

  it('validates editable memory, including unique IDs and explicit opt-in', () => {
    const note = { id: 'one', text: 'Honor the pauses.', active: false };
    expect(isAssistantBook({ tone: 'reader', notes: [note] })).toBe(true);
    expect(isAssistantBook({ tone: 'reader', notes: [note, note] })).toBe(false);
    expect(isAssistantBook({ tone: 'reader', notes: [{ ...note, active: 'yes' }] })).toBe(false);
  });

  it('reports descriptive rhythm in both languages', () => {
    const stats = measurePassage('¿Quién llega? ¿Quién llama a la puerta? Él.');
    expect(stats.lengths).toEqual([2, 5, 1]);
    expect(stats.echo).toEqual({ word: 'quién', count: 2 });
    expect(measurePassage('').lengths).toEqual([]);
  });
});
