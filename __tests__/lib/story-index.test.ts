import { describe, expect, it } from 'vitest';
import { defaultState, type StoryState } from '@/lib/store';
import {
  connect, connections, entryKey, keyOf, linkedChapters, mentions, moveEvent,
  putEntry, removeEntry, searchable, setPin, storyEntries, titleOf,
} from '@/lib/folio/story-index';

function book(): StoryState {
  return {
    ...defaultState,
    chapters: ['opening', 'end'].map(id => ({ id, title: id, content: 'Mara came home.', summary: '' })),
    characters: ['Mara', 'Iván'].map((name, i) => ({
      id: 'c' + i, name, role: 'keeper', relationships: '', description: 'keeps watch',
      dynamicRelationships: [{ targetId: 'c' + (1 - i), trustLevel: 80, tensionLevel: 10, dynamics: 'siblings' }],
    })),
    timeline_events: ['first', 'second'].map(id => ({ id, date: 'One winter', description: id, impact: '' })),
    world_rules: [{ id: 'rule', category: 'Sea', rule: 'No sailing after dark' }],
    locations: [{ id: 'c0', name: 'Old Port', description: '', importance: '', associatedRules: [] }],
    world_bible: [{ id: 'lore', title: 'Iván', category: 'history', content: 'A legend',
      source: 'user-written', lastUpdated: '2026-12-01', canonStatus: 'discarded' }],
  };
}

const mara = entryKey('character', 'c0');
const ivan = entryKey('character', 'c1');
const port = entryKey('place', 'c0');
const bond = entryKey('relationship', 'c0', 'c1');

describe('Story Index', () => {
  it('finds distinct names with accents, punctuation and boundaries without pinning suggestions', () => {
    const state = book();
    const entries = storyEntries(state);
    expect(mentions(entries, 'Marathon. Ivan reached Old\nPort.').map(keyOf)).toEqual([ivan, port]);
    expect(mentions(entries, '“Mara,” he said. Mara turned.').map(keyOf)).toEqual([mara]);
    expect(searchable(entries[1])).toContain('ivan keeper');
    expect(state.chapters[0].storyRefs).toBeUndefined();
    expect(keyOf(entries[0])).not.toBe(port);
  });

  it('keeps the pin with the correct chapter as names and order change', () => {
    let state = setPin(book(), 'end', mara, true);
    state = setPin(state, 'end', mara, true);
    state = putEntry(state, { kind: 'character', value: { ...state.characters[0], name: 'Marie' } });
    state = { ...state, chapters: [...state.chapters].reverse() };
    expect(linkedChapters(state.chapters, mara)).toEqual([state.chapters[0]]);
    expect(state.chapters[0].storyRefs).toEqual([mara]);
    expect(state.chapters[0].content).toBe('Mara came home.');
    expect(titleOf(storyEntries(state).find(e => keyOf(e) === bond)!)).toBe('Marie → Iván');
    expect(setPin(state, 'end', mara, false).chapters[0].storyRefs).toEqual([]);
  });

  it('edits one direction without changing the other, and rejects self relationships', () => {
    const state = book();
    const rel = { kind: 'relationship' as const, from: state.characters[0], to: state.characters[1],
      value: { ...state.characters[0].dynamicRelationships![0], trustLevel: 11 } };
    const changed = putEntry(state, rel);
    expect(changed.characters[0].dynamicRelationships).toEqual([rel.value]);
    expect(changed.characters[1].dynamicRelationships![0].trustLevel).toBe(80);
    expect(putEntry(state, { ...rel, to: rel.from })).toBe(state);
  });

  it('keeps manual connections symmetric, removable and distinct from directional dynamics', () => {
    const linked = connect(connect(book(), port, bond, true), bond, port, true);
    expect(connections(linked, port)).toEqual(new Set([bond]));
    expect(connections(linked, bond)).toEqual(new Set([port]));
    expect(linked.story_connections).toHaveLength(1);
    expect(connect(linked, port, bond, false).story_connections).toEqual([]);
    expect(connect(linked, mara, mara, true)).toBe(linked);
  });

  it('removes inbound relationships and stale links without deleting other references or prose', () => {
    const state = connect(connect(book(), port, ivan, true), port, bond, true);
    const pinned = [mara, bond, port, ivan].reduce((s, k) => setPin(s, 'opening', k, true), state);
    const next = removeEntry(pinned, mara);
    expect(next.characters).toHaveLength(1);
    expect(next.characters[0].dynamicRelationships).toEqual([]);
    expect(next.chapters[0].storyRefs).toEqual([port, ivan]);
    expect(next.chapters[0].content).toBe(pinned.chapters[0].content);
    expect(connections(next, port)).toEqual(new Set([ivan]));
    expect(pinned.chapters[0].storyRefs).toHaveLength(4);
  });

  it('keeps author-controlled chronology independent of dates and chapter order', () => {
    const state = setPin(book(), 'end', entryKey('event', 'second'), true);
    expect(moveEvent(state, 'first', -1)).toBe(state);
    const next = moveEvent(state, 'second', -1);
    expect(next.timeline_events.map(event => event.id)).toEqual(['second', 'first']);
    expect(next.chapters).toBe(state.chapters);
  });
});
