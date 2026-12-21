/**
 * CB-07 — Lexical serialization utilities.
 *
 * Converts between plain text, Lexical JSON, and HTML.
 * Used for migration, find-replace, prose analysis, and export.
 */

import type { SerializedEditorState } from 'lexical';

/**
 * Convert a plain-text string into a Lexical serialized state (JSON).
 * Each line becomes a paragraph node; empty lines are preserved.
 */
export function plaintextToLexicalJson(text: string): string {
  // The editor already accepts this exact shape on first open.
  return JSON.stringify(buildLexicalStateFromText(text));
}

/**
 * Build a raw Lexical SerializedEditorState from plain text.
 * This avoids needing a mounted editor for the conversion.
 */
export function buildLexicalStateFromText(text: string): SerializedEditorState {
  const lines = text.split('\n');
  const children = lines.map((line) => ({
    type: 'paragraph',
    version: 1,
    direction: null,
    format: '' as const,
    indent: 0,
    textFormat: 0,
    textStyle: '',
    children: line.length > 0
      ? [{ type: 'text', version: 1, text: line, format: 0, style: '', detail: 0, mode: 'normal' as const }]
      : [],
  }));

  return {
    root: {
      type: 'root',
      version: 1,
      direction: null,
      format: '' as const,
      indent: 0,
      children,
    },
  } as SerializedEditorState;
}

/**
 * Extract plain text from a Lexical serialized JSON string.
 * Each paragraph becomes a line; inline text is concatenated.
 */
export function lexicalJsonToPlaintext(json: string): string {
  try {
    const state: SerializedEditorState = JSON.parse(json);
    return state?.root?.type === 'root' && Array.isArray(state.root.children)
      ? extractTextFromNode(state.root) : json;
  } catch {
    return json; // Fallback: treat as plain text if parse fails
  }
}

type TextRun = { start: number; end: number; node: { text: string } };

// Keep search offsets and editable runs on the same traversal. Structural
// whitespace has a position in the preview but no editable text node.
function extractTextFromNode(root: Record<string, unknown>, runs?: TextRun[]): string {
  let text = '';
  function visit(node: Record<string, unknown>) {
    if (node.type === 'text' && typeof node.text === 'string') {
      const start = text.length;
      text += node.text;
      runs?.push({ start, end: text.length, node: node as { text: string } });
    } else if (node.type === 'linebreak') {
      text += '\n';
    } else if (node.type === 'tab') {
      text += '\t';
    } else if (Array.isArray(node.children)) {
      const block = node.type === 'root' || node.type === 'list';
      node.children.forEach((child, index) => {
        if (block && index > 0) text += '\n';
        visit(child);
      });
    }
  }
  visit(root);
  return text;
}

/** Work on a private copy only. Plain text uses a single editable run. */
export function editableText(content: string) {
  if (isLexicalJson(content)) {
    const state: SerializedEditorState = JSON.parse(content);
    const runs: TextRun[] = [];
    const text = extractTextFromNode(state.root, runs);
    return { text, runs, serialize: () => JSON.stringify(state) };
  }
  const node = { text: content };
  return { text: content, runs: [{ start: 0, end: content.length, node }], serialize: () => node.text };
}

/**
 * Detect whether a content string is Lexical JSON or plain text.
 */
export function isLexicalJson(content: string): boolean {
  if (!content || content.length < 10 || !content.trimStart().startsWith('{')) return false;
  try {
    const parsed = JSON.parse(content);
    return parsed?.root?.type === 'root' && Array.isArray(parsed.root.children);
  } catch {
    return false;
  }
}

/**
 * Get plain text from content regardless of format.
 * If it's Lexical JSON, extracts text. If it's plain text, returns as-is.
 */
export function getPlainText(content: string): string {
  // Manuscript-wide counts and previews can call this for every chapter.
  // Skip JSON.parse entirely for ordinary prose and parse rich text only once.
  return content?.trimStart().startsWith('{') ? lexicalJsonToPlaintext(content) : content;
}

// The desk must show the passage a revision will reopen, even if the
// author stopped in the middle of a styled paragraph or an imported text.
export function readingExcerpt(content: string, mark?: { path?: number[]; offset?: number }): string {
  const clip = (text: string, cursor: number) => {
    const before = text.slice(0, cursor).trimStart();
    const after = text.slice(cursor).trimEnd();
    if (before.length + after.length <= 122) return (before + after).trim();
    // Keep the caret within the first two lines on small screens. Only
    // split at word boundaries where possible. Allow unspaced scripts too.
    const head = Array.from(before.slice(-150)).slice(after ? -43 : -78).join('');
    const tail = Array.from(after.slice(0, 150)).slice(0, 77).join('');
    const left = head === before ? head : '…' + head.replace(/^\S+\s+/, '');
    const right = tail === after ? tail : tail.replace(/\s+\S+$/, '') + '…';
    return (left + right).trim();
  };
  const fallback = () => {
    const text = getPlainText(content).trim();
    return clip(text, text.length);
  };
  if (!mark?.path?.length || mark.offset === undefined) return fallback();
  try {
    const [row, ...path] = mark.path;
    const root = isLexicalJson(content) ? JSON.parse(content).root : buildLexicalStateFromText(content).root;
    const block = root.children[row];
    if (!block) return fallback();
    let node = block;
    let cursor = 0;
    for (const index of path) {
      if (!Array.isArray(node.children) || !node.children[index]) return fallback();
      for (let i = 0; i < index; i++) cursor += extractTextFromNode(node.children[i]).length;
      if (node.type === 'list') cursor += index;
      node = node.children[index];
    }
    const offset = Math.max(0, mark.offset);
    if (typeof node.text === 'string') cursor += Math.min(node.text.length, offset);
    else if (Array.isArray(node.children)) {
      cursor += extractTextFromNode({ ...node, children: node.children.slice(0, offset) }).length;
    } else return fallback();
    const paragraph = extractTextFromNode(block);
    if (paragraph.trim()) return clip(paragraph, cursor);
    // Writers often leave an empty line where the next scene will start.
    for (let i = row - 1; i >= 0; i--) {
      const previous = extractTextFromNode(root.children[i]).trim();
      if (previous) return clip(previous, previous.length);
    }
    const start = getPlainText(content).trim();
    return clip(start, 0);
  } catch { return fallback(); }
}

/**
 * Word count from any content format.
 */
export function wordCount(content: string): number {
  const text = getPlainText(content).trim();
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

/**
 * Detect whether Lexical JSON carries any rich formatting that would be lost
 * if the content were flattened to plain text. Used to decide whether to take
 * a recovery snapshot before a destructive conversion (e.g. entering Flow
 * mode, which edits plain text).
 *
 * Plain text and a plain-paragraphs-only Lexical document both return false.
 */
export function hasFormatting(content: string): boolean {
  if (!isLexicalJson(content)) return false;
  try {
    const state: SerializedEditorState = JSON.parse(content);
    return nodeHasFormatting(state.root as unknown as Record<string, unknown>);
  } catch {
    return false;
  }
}

function nodeHasFormatting(node: Record<string, unknown>): boolean {
  const type = node.type;

  if (type === 'text') {
    // Bold / italic / underline / strikethrough are encoded in the numeric
    // `format` bitfield; inline styles live in `style`.
    if (typeof node.format === 'number' && node.format !== 0) return true;
    if (typeof node.style === 'string' && node.style.trim() !== '') return true;
    return false;
  }

  // Any non-paragraph block (quote, heading, list, etc.) is structural formatting.
  if (type !== 'root' && type !== 'paragraph') return true;

  // Element-level alignment such as a centered scene break ("* * *").
  if (typeof node.format === 'string' && node.format !== '') return true;

  const children = node.children as Record<string, unknown>[] | undefined;
  if (Array.isArray(children)) {
    return children.some(nodeHasFormatting);
  }
  return false;
}

/**
 * Walk every text node in a Lexical JSON document and replace its text via
 * `transform`, preserving each node's formatting. Returns the re-serialized
 * JSON. Non-Lexical input is returned unchanged.
 *
 * For chapter-wide operations across formatting boundaries use editableText instead.
 */
export function mapLexicalText(content: string, transform: (text: string) => string): string {
  if (!isLexicalJson(content)) return content;
  try {
    const state = JSON.parse(content) as SerializedEditorState;
    mapNodeText(state.root as unknown as Record<string, unknown>, transform);
    return JSON.stringify(state);
  } catch {
    return content;
  }
}

function mapNodeText(node: Record<string, unknown>, transform: (text: string) => string): void {
  if (node.type === 'text' && typeof node.text === 'string') {
    node.text = transform(node.text);
    return;
  }
  const children = node.children as Record<string, unknown>[] | undefined;
  if (Array.isArray(children)) {
    for (const child of children) mapNodeText(child, transform);
  }
}
