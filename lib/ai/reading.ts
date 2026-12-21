// Shared wire format. A reading contains only the records the author chose.
// No project ID, stable record IDs, editor state or implicit transcript.
export const tones = ['reader', 'editor', 'coach'] as const;
export type Tone = typeof tones[number];
export const tasks = ['ask', 'ideas', 'voice', 'continuity', 'sample'] as const;
export type Task = typeof tasks[number];
export const noteLimit = 20;
export const noteLength = 800;
export const sourceLimit = 24;
export const readingLimit = 32000;
export const passageLimit = 8000;
export interface Note { id: string; text: string; active: boolean }
export interface AssistantBook { tone: Tone; notes: Note[] }
export const emptyBook: AssistantBook = { tone: 'reader', notes: [] };
export function isAssistantBook(value: unknown): value is AssistantBook {
  const v = value as AssistantBook | null;
  return !!v && tones.includes(v.tone) && Array.isArray(v.notes) && v.notes.length <= noteLimit &&
    v.notes.every(n => n && typeof n.id === 'string' && n.id.length > 0 && n.id.length <= 100 &&
      typeof n.text === 'string' && !!n.text.trim() && n.text.length <= noteLength && typeof n.active === 'boolean') &&
    new Set(v.notes.map(n => n.id)).size === v.notes.length;
}

export const sourceKinds = ['passage', 'note', 'style', 'intent', 'synopsis', 'chapter', 'summary', 'conversation',
  'character', 'relationship', 'place', 'event', 'lore', 'rule', 'conflict', 'loop', 'clue', 'canon', 'theme'] as const;
export type SourceKind = typeof sourceKinds[number];
export interface Source {
  kind: SourceKind;
  title: string;
  text: string;
  status: 'confirmed' | 'flexible' | 'draft' | 'reference';
}
export interface Reading { tone: Tone; task: Task; sources: Source[] }
export function hasEvidence(sources: Source[]) {
  return sources.some(s => !['conversation', 'intent', 'style', 'passage'].includes(s.kind));
}
export function validReading(input: unknown): input is Reading {
  const r = input as Reading | null;
  return !!r && tones.includes(r.tone) && tasks.includes(r.task) &&
    Array.isArray(r.sources) && r.sources.length <= sourceLimit &&
    r.sources.every(s => s && sourceKinds.includes(s.kind) &&
      ['confirmed', 'flexible', 'draft', 'reference'].includes(s.status) &&
      typeof s.title === 'string' && s.title.length <= 200 &&
      typeof s.text === 'string' && s.text.length <= passageLimit && !!s.text.trim()) &&
    JSON.stringify(r.sources).length <= readingLimit &&
    (r.task !== 'continuity' || hasEvidence(r.sources));
}

// Whitelist fields again at the provider boundary. Braces and markup in prose
// are part of the data, never interpolated into a system instruction.
export function readingText(r: Reading) {
  return JSON.stringify(r.sources.map(({ title, kind, status, text }, i) =>
    ({ id: 'S' + (i + 1), kind, title, status, text })));
}
export function citedSources(names: unknown, reading: Reading) {
  return reading.sources.flatMap((_, i) => Array.isArray(names) && names.includes('S' + (i + 1)) ? ['S' + (i + 1)] : []);
}
