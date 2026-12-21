/**
 * Phase 4.2 / MP-06 — find-and-replace across chapters.
 *
 * Pure algorithm. The UI layer maps chapters → calls findAll/replaceAll →
 * persists the result. Versioning happens at the chapter level (existing
 * chapterVersions Dexie store) so writers can roll a Replace-All back.
 *
 * CB-07: chapter content may be Lexical JSON. Searching runs over the plain
 * text (so matches and previews read naturally); replacing walks the Lexical
 * text nodes in place so rich formatting survives. Plain-text content takes
 * the original fast path unchanged.
 */

import { editableText, getPlainText } from '@/lib/editor/serialization';

export type FindScope = 'current-chapter' | 'all-chapters';

export interface FindOptions {
  caseSensitive?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
  scope?: FindScope;
}

export interface Match {
  chapterId: string;
  chapterTitle: string;
  index: number;
  length: number;
  /** The exact substring that matched (may differ from the query under
   *  case-insensitive or regex mode — e.g. query "the" matching "The"/"THE"). */
  matchText: string;
  contextBefore: string;
  contextAfter: string;
}

const CONTEXT_RADIUS = 50;
export const MAX_MATCHES_PER_CHAPTER = 5_000;
/** Defensive upper bound — manuscripts on free tier won't approach this. */
export const MAX_MATCHES_TOTAL = 50_000;

function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build the regex used for both findAll and replaceAll. Throws when regex
 * mode is on and the user-supplied pattern is invalid; callers should
 * catch and surface an error to the UI.
 */
export function buildPattern(query: string, opts: FindOptions = {}): RegExp {
  const flags = (opts.caseSensitive ? 'g' : 'gi') + (opts.wholeWord ? 'u' : '');
  let body: string;
  if (opts.regex) {
    body = query;
  } else {
    body = escapeRegex(query);
  }
  if (opts.wholeWord) {
    // JS word boundaries split names like Mamá and words with combining marks.
    const word = '[\\p{L}\\p{M}\\p{N}_]';
    body = `(?<!${word})(?:${body})(?!${word})`;
  }
  // Dynamic by design: plain queries are escaped above; regex mode is an
  // explicit user opt-in (invalid patterns throw and are surfaced to the UI).
  // eslint-disable-next-line security/detect-non-literal-regexp
  return new RegExp(body, flags);
}

function takeContext(text: string, start: number, end: number): { before: string; after: string } {
  const beforeStart = Math.max(0, start - CONTEXT_RADIUS);
  const afterEnd = Math.min(text.length, end + CONTEXT_RADIUS);
  return {
    before: text.slice(beforeStart, start),
    after: text.slice(end, afterEnd),
  };
}

/**
 * Find every match of `query` inside one chapter. Returns at most
 * MAX_MATCHES_PER_CHAPTER hits. The dialog flags a full batch.
 */
export function findInChapter(
  chapter: { id: string; title: string; content: string },
  query: string,
  opts: FindOptions = {},
): Match[] {
  if (!query) return [];
  const text = getPlainText(chapter.content);
  const pattern = buildPattern(query, opts);
  const matches: Match[] = [];
  for (const exec of text.matchAll(pattern)) {
    const start = exec.index;
    const end = start + exec[0].length;
    const { before, after } = takeContext(text, start, end);
    matches.push({
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      index: start,
      length: exec[0].length,
      matchText: exec[0],
      contextBefore: before,
      contextAfter: after,
    });
    if (matches.length >= MAX_MATCHES_PER_CHAPTER) break;
  }
  return matches;
}

/**
 * Run findInChapter across multiple chapters. Honors the scope option:
 * 'current-chapter' restricts to the first chapter in the input, even if
 * more are passed. 'all-chapters' walks the whole list. Returns at most
 * MAX_MATCHES_TOTAL matches in document order.
 */
export function findAll(
  chapters: { id: string; title: string; content: string }[],
  query: string,
  opts: FindOptions = {},
): Match[] {
  if (!query) return [];
  const scope: FindScope = opts.scope ?? 'all-chapters';
  const targets = scope === 'current-chapter' ? chapters.slice(0, 1) : chapters;
  const results: Match[] = [];
  for (const ch of targets) {
    const matches = findInChapter(ch, query, opts);
    results.push(...matches);
    if (results.length >= MAX_MATCHES_TOTAL) {
      return results.slice(0, MAX_MATCHES_TOTAL);
    }
  }
  return results;
}

// Leave common affixes in their existing styles, comparing Unicode code
// points so an edit cannot strand half an emoji in a different styled run.
function changedRange({ index, length, matchText }: Match, replacement: string) {
  const before = Array.from(matchText);
  const after = Array.from(replacement);
  let prefix = 0;
  let suffix = 0;
  const limit = Math.min(before.length, after.length);
  while (prefix < limit && before[prefix] === after[prefix]) prefix++;
  while (prefix + suffix < limit && before.at(-1 - suffix) === after.at(-1 - suffix)) suffix++;
  return {
    start: index + before.slice(0, prefix).join('').length,
    stop: index + length - before.slice(before.length - suffix).join('').length,
    insert: after.slice(prefix, after.length - suffix).join(''),
  };
}

/**
 * Apply only the ranges the writer approved. Searching separately in each
 * styled run would invent word boundaries, reapply anchors and defeat caps.
 */
export function replaceMatchesInChapter(
  content: string,
  matches: readonly Match[],
  replacement: string,
): { newContent: string; replaced: number } {
  if (!matches.length) return { newContent: content, replaced: 0 };
  const { text, runs, serialize } = editableText(content);
  let replaced = 0;
  // Append unchanged spans once, even for thousands of hits in one paragraph.
  // Each cursor points into the original text, never into an edited run.
  const cursors = new Map<typeof runs[number], number>();
  let first = 0;
  for (const match of matches) {
    const { index, length, matchText } = match;
    const end = index + length;
    if (text.slice(index, end) !== matchText) throw new Error('The manuscript changed before replacement.');
    while (first < runs.length && runs[first].end < index) first++;
    if (!runs[first] || runs[first].start > index) continue;
    // At a style boundary a zero-width insertion belongs to the following word.
    while (runs[first].end === index && runs[first + 1]?.start === index) first++;
    let last = first;
    while (runs[last].end < end && runs[last + 1]?.start === runs[last].end) last++;
    // Never consume a paragraph break, soft return or tab node.
    if (runs[last].end < end) continue;
    const change = first === last ? { start: index, stop: end, insert: replacement }
      : changedRange(match, replacement);
    while (first < last && runs[first].end <= change.start) first++;
    for (let j = first; j <= last; j++) {
      const run = runs[j];
      const cursor = cursors.get(run);
      if (cursor === undefined) run.node.text = '';
      if (j === first) run.node.text += text.slice(cursor ?? run.start, change.start) + change.insert;
      cursors.set(run, Math.min(run.end, change.stop));
      if (run.end >= change.stop) break;
    }
    replaced++;
  }
  for (const [run, cursor] of cursors) run.node.text += text.slice(cursor, run.end);
  return { newContent: replaced ? serialize() : content, replaced };
}

export function replaceAllInChapter(
  content: string,
  query: string,
  replacement: string,
  opts: FindOptions = {},
): { newContent: string; replaced: number } {
  const matches = findInChapter({ id: '', title: '', content }, query, opts);
  return replaceMatchesInChapter(content, matches, replacement);
}
