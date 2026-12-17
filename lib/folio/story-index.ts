import type {
  Character, CharacterRelationship, TimelineEvent, Location, WorldRule, StoryState, Chapter,
} from '@/lib/store';
import type { WorldBibleSection } from '@/lib/types/world-bible';

export const kinds = ['character', 'relationship', 'event', 'place', 'rule', 'lore'] as const;
export type Kind = typeof kinds[number];
export type Entry =
  | { kind: 'character'; value: Character }
  | { kind: 'event'; value: TimelineEvent }
  | { kind: 'place'; value: Location }
  | { kind: 'rule'; value: WorldRule }
  | { kind: 'lore'; value: WorldBibleSection }
  | { kind: 'relationship'; value: CharacterRelationship; from: Character; to: Character };

export function entryKey(kind: Kind, id: string, target?: string) {
  return JSON.stringify(target === undefined ? [kind, id] : [kind, id, target]);
}

export function keyOf(entry: Entry) {
  return entry.kind === 'relationship'
    ? entryKey(entry.kind, entry.from.id, entry.to.id)
    : entryKey(entry.kind, entry.value.id);
}

export function titleOf(entry: Entry): string {
  switch (entry.kind) {
    case 'relationship': return entry.from.name + ' → ' + entry.to.name;
    case 'character': case 'place': return entry.value.name;
    case 'event': return entry.value.description;
    case 'rule': return entry.value.rule;
    case 'lore': return entry.value.title;
  }
}

export function storyEntries(book: Pick<StoryState, 'characters' | 'timeline_events' | 'world_bible' | 'locations' | 'world_rules'>): Entry[] {
  const cast = new Map(book.characters.map(c => [c.id, c]));
  const list: Entry[] = [];
  for (const value of book.characters) list.push({ kind: 'character', value });
  for (const from of book.characters) {
    for (const value of from.dynamicRelationships ?? []) {
      const to = cast.get(value.targetId);
      if (to && to !== from) list.push({ kind: 'relationship', value, from, to });
    }
  }
  for (const value of book.timeline_events) list.push({ kind: 'event', value });
  for (const value of book.locations) list.push({ kind: 'place', value });
  for (const value of book.world_rules) list.push({ kind: 'rule', value });
  for (const value of book.world_bible) list.push({ kind: 'lore', value });
  return list;
}

export function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

export function searchable(entry: Entry) {
  const parts = [titleOf(entry)];
  switch (entry.kind) {
    case 'character': {
      const c = entry.value;
      parts.push(c.role, c.description, c.coreIdentity ?? '', c.relationships, ...Object.values(c.currentState ?? {}));
      break;
    }
    case 'relationship': parts.push(entry.value.dynamics); break;
    case 'event': parts.push(entry.value.date, entry.value.impact); break;
    case 'place': parts.push(entry.value.description, entry.value.importance, ...(entry.value.associatedRules ?? [])); break;
    case 'rule': parts.push(entry.value.category); break;
    case 'lore': parts.push(entry.value.category, entry.value.content); break;
  }
  return normalize(parts.join(' '));
}

// Suggestions are literal whole-name matches. They never write links or change prose.
export function mentions(entries: Entry[], prose: string) {
  const words = (s: string) => normalize(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const text = ' ' + words(prose) + ' ';
  return entries.filter(entry => {
    if (entry.kind !== 'character' && entry.kind !== 'place' && entry.kind !== 'lore') return false;
    const name = words(titleOf(entry));
    return entry.value.canonStatus !== 'discarded' && name.length > 1 && text.includes(' ' + name + ' ');
  });
}

export function setPin(book: StoryState, chapterId: string, key: string, pin: boolean): StoryState {
  return { ...book, chapters: book.chapters.map(ch => {
    if (ch.id !== chapterId) return ch;
    const refs = new Set(ch.storyRefs);
    if (pin) refs.add(key);
    else refs.delete(key);
    return { ...ch, storyRefs: Array.from(refs) };
  }) };
}

export function linkedChapters(chapters: Chapter[], key: string) {
  return chapters.filter(ch => ch.storyRefs?.includes(key));
}

export function connect(book: StoryState, left: string, right: string, add: boolean): StoryState {
  if (left === right) return book;
  const links = (book.story_connections ?? []).filter(([a, b]) =>
    !(a === left && b === right) && !(a === right && b === left));
  if (add) links.push([left, right]);
  return { ...book, story_connections: links };
}

export function connections(book: StoryState, key: string) {
  const keys = new Set<string>();
  for (const [a, b] of book.story_connections ?? []) {
    if (a === key) keys.add(b);
    if (b === key) keys.add(a);
  }
  return keys;
}

function upsert<T extends { id: string }>(items: T[], value: T): T[] {
  return items.some(item => item.id === value.id)
    ? items.map(item => item.id === value.id ? { ...item, ...value } : item)
    : [...items, value];
}

// Editing a quick reference leaves unrelated details (history, AI provenance,
// chapter text and the opposite direction of a relationship) untouched.
export function putEntry(book: StoryState, entry: Entry): StoryState {
  switch (entry.kind) {
    case 'character': return { ...book, characters: upsert(book.characters, entry.value) };
    case 'place': return { ...book, locations: upsert(book.locations, entry.value) };
    case 'event': return { ...book, timeline_events: upsert(book.timeline_events, entry.value) };
    case 'rule': return { ...book, world_rules: upsert(book.world_rules, entry.value) };
    case 'lore': return { ...book, world_bible: upsert(book.world_bible, entry.value) };
    case 'relationship': {
      if (entry.from.id === entry.to.id || !book.characters.some(c => c.id === entry.to.id)) return book;
      const link = { ...entry.value, targetId: entry.to.id };
      return { ...book, characters: book.characters.map(c => {
        if (c.id !== entry.from.id) return c;
        const existing = c.dynamicRelationships ?? [];
        const matches = existing.some(r => r.targetId === link.targetId);
        const dynamicRelationships = matches
          ? existing.map(r => r.targetId === link.targetId ? link : r)
          : [...existing, link];
        return { ...c, dynamicRelationships };
      }) };
    }
  }
}

export function moveEvent(book: StoryState, id: string, step: -1 | 1) {
  const events = [...book.timeline_events];
  const i = events.findIndex(e => e.id === id);
  if (i < 0 || !events[i + step]) return book;
  [events[i], events[i + step]] = [events[i + step], events[i]];
  return { ...book, timeline_events: events };
}

export function pruneReferences(book: StoryState): StoryState {
  const live = new Set(storyEntries(book).map(keyOf));
  return {
    ...book,
    chapters: book.chapters.map(ch => ch.storyRefs
      ? { ...ch, storyRefs: ch.storyRefs.filter(key => live.has(key)) } : ch),
    story_connections: book.story_connections?.filter(([a, b]) => live.has(a) && live.has(b)),
  };
}

export function removeEntry(book: StoryState, key: string): StoryState {
  const characters = book.characters
    .filter(c => entryKey('character', c.id) !== key)
    .map(c => ({
      ...c,
      dynamicRelationships: c.dynamicRelationships?.filter(r =>
        entryKey('character', r.targetId) !== key && entryKey('relationship', c.id, r.targetId) !== key),
    }));
  return pruneReferences({
    ...book, characters,
    timeline_events: book.timeline_events.filter(e => entryKey('event', e.id) !== key),
    locations: book.locations.filter(l => entryKey('place', l.id) !== key),
    world_rules: book.world_rules.filter(r => entryKey('rule', r.id) !== key),
    world_bible: book.world_bible.filter(s => entryKey('lore', s.id) !== key),
  });
}

export function storyUrl(kind: Kind, key?: string) {
  return '/story?section=' + kind + (key ? '&entry=' + encodeURIComponent(key) : '');
}
