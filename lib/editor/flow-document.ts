import type { Bookmark } from '@/lib/folio/bookmark';
import { buildLexicalStateFromText, getPlainText, isLexicalJson } from './serialization';

type Run = { type: 'text'; text: string; format: number; style: string };
type Paragraph = { version: number; type: 'paragraph'; children: Run[]; format: string };
type Document = { root: { children: Paragraph[] } };

// Flow represents a line per paragraph. Other node types (such as inline
// breaks or embedded objects) must stay in the rich editor.
export function supportsFlow(raw: string): boolean {
  if (!isLexicalJson(raw)) return true;
  const { root } = JSON.parse(raw) as Document;
  return Array.isArray(root.children) && root.children.length > 0 &&
    root.children.every(p => p.type === 'paragraph' && Array.isArray(p.children) &&
      p.children.every(r => r.type === 'text' && typeof r.text === 'string' && !/[\r\n]/.test(r.text)));
}

function position(text: string, index: number) {
  const prefix = text.slice(0, index);
  return { row: prefix.split('\n').length - 1, column: index - prefix.lastIndexOf('\n') - 1 };
}

function slice(runs: Run[], from: number, to = Infinity): Run[] {
  let index = 0;
  const result: Run[] = [];
  for (const run of runs) {
    const text = run.text.slice(Math.max(0, from - index), Math.max(0, to - index));
    if (text) result.push({ ...run, text });
    index += run.text.length;
    if (index >= to) break;
  }
  return result;
}

function paragraphs(text: string) {
  return buildLexicalStateFromText(text).root.children as Paragraph[];
}

// Lexical positions refer to a paragraph and formatted text run. A textarea
// counts UTF-16 code units, with one newline between paragraphs.
export function flowOffset(raw: string, mark?: Bookmark) {
  const text = getPlainText(raw);
  if (!mark?.path?.length || mark.offset === undefined) return text.length;
  const [row, child] = mark.path;
  const blocks: Paragraph[] = isLexicalJson(raw) ? JSON.parse(raw).root.children : paragraphs(text);
  if (!blocks[row]) return text.length;
  const runs = blocks[row].children;
  const beforeRow = text.split('\n').slice(0, row).reduce((n, line) => n + line.length + 1, 0);
  const beforeRun = runs.slice(0, child ?? mark.offset).reduce((n, run) => n + run.text.length, 0);
  const within = child === undefined ? 0 : Math.min(runs[child]?.text.length ?? 0, Math.max(0, mark.offset));
  return beforeRow + beforeRun + within;
}

export function flowBookmark(raw: string, offset: number): Omit<Bookmark, 'id'> {
  const text = getPlainText(raw);
  const { row, column } = position(text, Math.max(0, Math.min(offset, text.length)));
  const block: Paragraph = isLexicalJson(raw) ? JSON.parse(raw).root.children[row] : paragraphs(text)[row];
  let remaining = column;
  for (const [index, run] of block.children.entries()) {
    if (remaining <= run.text.length) return { path: [row, index], offset: remaining };
    remaining -= run.text.length;
  }
  return { path: [row], offset: block.children.length };
}

// Record one textarea input at a time, before debouncing disk writes. A
// single diff at save time would lose styled runs between unrelated edits.
export class FlowDocument {
  private doc?: Document;
  private text: string;

  constructor(raw: string) {
    this.text = getPlainText(raw);
    if (isLexicalJson(raw)) this.doc = JSON.parse(raw);
  }

  change(text: string) {
    const before = this.text;
    if (text === before) return;
    if (this.doc) {
      let start = 0;
      const end = Math.min(text.length, before.length);
      if (text.startsWith(before)) start = before.length;
      else while (start < end && text[start] === before[start]) start++;
      let tail = 0;
      while (tail < end - start && text[text.length - tail - 1] === before[before.length - tail - 1]) tail++;

      const left = position(before, start);
      const right = position(before, before.length - tail);
      const blocks = this.doc.root.children;
      const first = blocks[left.row];
      const last = blocks[right.row];
      const inserted = paragraphs(text.slice(start, text.length - tail));
      const prefix = slice(first.children, 0, left.column);
      const suffix = slice(last.children, right.column);
      const head = inserted[0];
      // Inherit inline formatting inside a run, but don't extend emphasis
      // when starting new prose at a boundary.
      const prior = prefix[prefix.length - 1];
      if (prior && suffix[0] && prior.format === suffix[0].format && prior.style === suffix[0].style && head.children[0]) {
        head.children[0] = { ...prior, text: head.children[0].text };
      }
      inserted[0] = { ...first, children: [...prefix, ...head.children] };
      const endIndex = inserted.length - 1;
      const final = inserted[endIndex];
      inserted[endIndex] = {
        ...(endIndex && suffix.length ? last : final),
        children: [...final.children, ...suffix],
      };
      // Coalesce adjacent text so a long session doesn't create one node per key.
      for (const paragraph of inserted) {
        const merged: Run[] = [];
        for (const run of paragraph.children) {
          const prev = merged[merged.length - 1];
          if (prev && prev.format === run.format && prev.style === run.style) prev.text += run.text;
          else merged.push(run);
        }
        paragraph.children = merged;
      }
      blocks.splice(left.row, right.row - left.row + 1, ...inserted);
    }
    this.text = text;
  }

  serialize() {
    return JSON.stringify(this.doc ?? buildLexicalStateFromText(this.text));
  }
}
