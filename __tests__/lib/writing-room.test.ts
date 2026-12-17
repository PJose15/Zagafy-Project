import { describe, expect, it } from 'vitest';
import { FlowDocument, supportsFlow } from '@/lib/editor/flow-document';
import { buildLexicalStateFromText, getPlainText } from '@/lib/editor/serialization';
import { defaults, parseTypography } from '@/lib/folio/typography';
import { createEmptyGenesis } from '@/lib/types/genesis';
import { convertGenesisToStory } from '@/lib/genesis-converter';

describe('writing room', () => {
  it('only creates story material the author supplied', () => {
    const answers = createEmptyGenesis();
    answers.projectName = 'Low Water';
    answers.logline = 'The harbour disappears.';
    expect(convertGenesisToStory(answers)).toMatchObject({
      characters: [], active_conflicts: [], world_rules: [], synopsis: answers.logline,
    });
    answers.protagonist.name = 'June';
    const result = convertGenesisToStory(answers);
    expect(result.characters).toHaveLength(1);
    expect(result.active_conflicts).toEqual([]);
    answers.antagonist.type = 'force';
    answers.antagonist.name = 'The tide';
    answers.protagonist.name = '';
    expect(convertGenesisToStory(answers).active_conflicts?.[0].title).toBe('The tide');
  });

  it('ignores malformed type preferences and retains safe settings', () => {
    expect(parseTypography('{oops')).toEqual(defaults);
    expect(parseTypography('null')).toEqual(defaults);
    expect(parseTypography(JSON.stringify({ face: '__proto__', size: 500, width: 46, leading: -3, check: false })))
      .toEqual({ ...defaults, width: 46, check: false });
  });

  it('preserves inline emphasis and paragraph alignment between separate Flow edits', () => {
    const state = JSON.parse(JSON.stringify(buildLexicalStateFromText('First\nMara\n* * *\nLast')));
    state.root.children[1].children[0].format = 3;
    state.root.children[2].format = 'center';
    const raw = JSON.stringify(state);
    expect(supportsFlow(raw)).toBe(true);
    const doc = new FlowDocument(raw);
    doc.change('First light\nMara\n* * *\nLast');
    doc.change('First light\nMaria\n* * *\nLast');
    doc.change('First light\nMaria\n* * *\nLast lines\n\nMore');
    const saved = JSON.parse(doc.serialize());
    expect(saved.root.children[1].children).toMatchObject([{ text: 'Maria', format: 3 }]);
    expect(saved.root.children[2].format).toBe('center');
    expect(getPlainText(doc.serialize())).toBe('First light\nMaria\n* * *\nLast lines\n\nMore');
  });

  it('keeps inserted prose separate from emphasis and supports multiline replacements', () => {
    const state = JSON.parse(JSON.stringify(buildLexicalStateFromText('Día')));
    state.root.children[0].children[0].format = 1;
    const doc = new FlowDocument(JSON.stringify(state));
    doc.change('Día uno');
    doc.change('Día uno\nLa isla\nDos');
    doc.change('Día dos');
    expect(getPlainText(doc.serialize())).toBe('Día dos');
    expect(JSON.parse(doc.serialize()).root.children[0].children)
      .toMatchObject([{ text: 'Día', format: 1 }, { text: ' dos', format: 0 }]);
    doc.change('');
    doc.change('🌊');
    expect(getPlainText(doc.serialize())).toBe('🌊');
  });

  it('does not send unsupported nodes to the plain text editor', () => {
    const state = JSON.parse(JSON.stringify(buildLexicalStateFromText('one')));
    state.root.children[0].children.push({ type: 'linebreak', version: 1 });
    expect(supportsFlow(JSON.stringify(state))).toBe(false);
  });
});
