import type { Chapter, StoryState } from '@/lib/store';
import { getPlainText } from '@/lib/editor/serialization';
import { keyOf, mentions, storyEntries, titleOf, type Entry } from '@/lib/folio/story-index';
import { passageLimit, type Source, type SourceKind } from './reading';

export interface Choice {
  key: string;
  source: Source;
  reason?: 'pinned' | 'mentioned' | 'linked' | 'current';
  clipped?: boolean;
}

function entryText(entry: Entry, order: Map<string, number>): string {
  switch (entry.kind) {
    case 'relationship': {
      const { dynamics, tensionLevel, trustLevel } = entry.value;
      return [dynamics, 'Trust ' + trustLevel, 'Tension ' + tensionLevel].join('\n');
    }
    case 'character': {
      const c = entry.value;
      return [c.role, c.description, c.coreIdentity, c.relationships,
        ...Object.entries(c.currentState ?? {}).filter(([, value]) => value).map(([k, v]) => k + ' = ' + v)].filter(Boolean).join('\n');
    }
    case 'event': return ['Order ' + order.get(entry.value.id), entry.value.date, entry.value.impact].filter(Boolean).join('\n');
    case 'place': return [entry.value.description, entry.value.importance, ...(entry.value.associatedRules ?? [])].filter(Boolean).join('\n');
    case 'lore': return entry.value.content;
    case 'rule': return entry.value.rule;
  }
}

export function readingSources(book: StoryState, chapter: Chapter | undefined, selection: string) {
  const choices: Choice[] = [];
  function add(key: string, kind: SourceKind, title: string, text: string, status: Source['status'] | 'discarded' = 'reference',
    reason?: Choice['reason']) {
    if (status === 'discarded' || !text?.trim()) return;
    choices.push({ key, reason, clipped: text.length > passageLimit || title.length > 200,
      source: { kind, title: title.slice(0, 200), text: text.slice(0, passageLimit), status } });
  }

  // The author can opt in to an excerpt without sharing any surrounding text.
  add('passage', 'passage', '', selection);
  add('style', 'style', '', book.style_profile);
  add('intent', 'intent', '', book.author_intent);
  add('synopsis', 'synopsis', '', book.synopsis);
  const current = chapter?.canonStatus === 'discarded' ? undefined : chapter;
  const prose = current ? getPlainText(current.content) : '';
  if (current) {
    add('summary:' + current.id, 'summary', current.title, current.summary, current.canonStatus ?? 'draft', 'current');
    add('chapter:' + current.id, 'chapter', current.title, prose, current.canonStatus ?? 'draft');
  }
  const pins = new Set(current?.storyRefs);
  const entries = storyEntries(book).filter(e => e.kind === 'relationship'
    ? e.from.canonStatus !== 'discarded' && e.to.canonStatus !== 'discarded'
    : e.value.canonStatus !== 'discarded');
  const named = new Set(mentions(entries, selection || prose).map(keyOf));
  const nearby = new Set([...pins, ...named]);
  const linked = new Set<string>();
  for (const [a, b] of book.story_connections ?? []) {
    if (nearby.has(a)) linked.add(b);
    if (nearby.has(b)) linked.add(a);
  }
  const order = new Map(book.timeline_events.filter(e => e.canonStatus !== 'discarded').map((v, i) => [v.id, i + 1]));
  for (const entry of entries) {
    const key = keyOf(entry);
    if (entry.kind === 'relationship' && [entry.from, entry.to].some(c => nearby.has(keyOf({ kind: 'character', value: c })))) linked.add(key);
    const source = entry.kind === 'relationship' ? '' : entry.value.source;
    const provenance = source === 'ai-inferred' || source === 'ai-extracted' ? '[AI inference]\n' : '';
    add(key, entry.kind, titleOf(entry), provenance + (entryText(entry, order) || titleOf(entry)),
      entry.kind === 'relationship' ? 'reference' : entry.value.canonStatus ?? 'draft',
      pins.has(key) ? 'pinned' : named.has(key) ? 'mentioned' : linked.has(key) ? 'linked' : undefined);
  }
  for (const c of book.chapters) if (c.id !== current?.id) add('summary:' + c.id, 'summary', c.title, c.summary, c.canonStatus ?? 'draft');
  for (const c of book.active_conflicts) add('conflict:' + c.id, 'conflict', c.title, [c.status, c.description].join('\n'), c.canonStatus ?? 'draft');
  for (const c of book.open_loops) add('loop:' + c.id, 'loop', c.status, c.description, c.canonStatus ?? 'draft');
  for (const c of book.foreshadowing_elements) add('clue:' + c.id, 'clue', c.clue, c.payoff || c.clue, c.canonStatus ?? 'draft');
  for (const c of book.themes) add('theme:' + c.id, 'theme', c.theme, c.evidence?.join('\n') || c.theme, c.canonStatus ?? 'draft');
  for (const c of book.canon_items) {
    if (c.status !== 'discarded') add('canon:' + c.id, 'canon', c.category, c.description, c.status === 'confirmed' ? 'confirmed' : 'draft');
  }
  const history = book.chat_messages.filter(m => m.id !== 'welcome').slice(-6)
    .map(m => m.role + ' · ' + m.content.slice(0, 1200)).join('\n');
  add('conversation', 'conversation', '', history);
  return choices.sort((a, b) => Number(!!b.reason) - Number(!!a.reason));
}
