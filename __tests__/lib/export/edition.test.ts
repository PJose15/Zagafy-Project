// @vitest-environment node
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { isEdition, measures, newEdition, paragraphStyle, reviewEdition, sectionsFor } from '@/lib/export/edition';
import { buildManuscriptModel } from '@/lib/export/manuscript-model';
import { buildEpub } from '@/lib/export/epub-builder';
import { buildManuscriptPdf } from '@/lib/export/pdf-builder';
import { buildManuscriptDocx } from '@/lib/export/docx-builder';

const edition = {
  ...newEdition({ title: 'Luz & sal', author_name: 'Luz López', language: 'Spanish' }),
  copyright: '© Luz', dedication: 'Para papá', epigraph: 'El mar.', acknowledgments: 'Gracias', about: 'Soy Luz.',
};
const content = JSON.stringify({ root: { type: 'root', children: [
  { type: 'paragraph', children: [{ type: 'text', text: '¡Mar!', format: 3 }, { type: 'linebreak' }, { type: 'text', text: '<light>' }] },
  { type: 'paragraph', children: [{ type: 'text', text: 'El viento.' }] },
  { type: 'paragraph', children: [{ type: 'text', text: '#'}] },
  { type: 'paragraph', children: [{ type: 'text', text: 'Otra vez.' }] },
] } });
const input = {
  title: edition.title, author: { name: edition.byline, email: 'private@example.com', address: 'Private Road' },
  chapters: [{ title: 'La isla', content }, { title: 'El faro', content: 'La noche.' }],
  options: { titlePage: true, edition },
};
const model = buildManuscriptModel(input);

describe('book design and final review', () => {
  it('validates restored and posted settings before using them', () => {
    expect(isEdition(edition)).toBe(true);
    for (const patch of [{ trim: 'constructor' }, { size: -1 }, { format: 'zip' }, { byline: 1 },
      { dedication: 'x'.repeat(20001) }, { excluded: [4] }, { pageNumbers: 1 }]) {
      expect(isEdition({ ...edition, ...patch })).toBe(false);
    }
    expect(measures(edition)).toMatchObject({ width: 432, height: 648, margin: 48 });
  });

  it('numbers a selection in edition order and keeps intentional titles in title-only mode', () => {
    const selection = buildManuscriptModel({ ...input, chapters: [
      { title: 'Chapter 3', content }, { title: 'Capítulo 1', content }, { title: 'Chapter 9 lives', content },
    ] });
    const chapters = (layout: typeof edition.layout) =>
      sectionsFor(selection, { ...edition, layout }).filter(s => s.kind === 'chapter');
    expect(chapters('roman').map(s => [s.label, s.heading, s.kicker])).toEqual([
      ['Capítulo 1', 'I', ''], ['Capítulo 2', 'II', ''], ['Chapter 9 lives', 'Chapter 9 lives', 'III'],
    ]);
    expect(chapters('classic').map(s => s.heading)).toEqual(['Capítulo 1', 'Capítulo 2', 'Chapter 9 lives']);
    expect(chapters('plain').map(s => s.heading)).toEqual(['Chapter 3', 'Capítulo 1', 'Chapter 9 lives']);
  });

  it('orders matter, skips blanks and starts chapters and new scenes flush left', () => {
    const e = { ...edition, epigraph: '   ', scene: 'dots' as const, layout: 'roman' as const };
    const pages = sectionsFor(model, e);
    expect(pages.map(s => s.id)).toEqual(['title','copyright','dedication','contents','ch1','ch2','acknowledgments','about']);
    expect(pages[3].label).toBe('Índice');
    expect(pages[5].kicker).toBe('II');
    expect(pages[4].paragraphs.map((_, i) => paragraphStyle(e, pages[4], i).indent)).toEqual([false,true,false,false]);
    expect(paragraphStyle(e, pages[4], 2)).toMatchObject({ align: 'center', separator: '•   •   •' });
    expect(pages[4].paragraphs[0].runs[1].text).toBe('\n');
  });

  it('distinguishes empty chapters from advisory review items', () => {
    const flagged = buildManuscriptModel({ ...input, chapters: [
      { title: 'A', content: '***' }, { title: 'a', content: 'TODO. Check the café. 🌊' },
    ] });
    expect(reviewEdition(flagged, edition)).toMatchObject({ empty: [0], repeated: [1], unfinished: [1], blocked: true, unusual: '🌊' });
    expect(reviewEdition(model, { ...edition, title: ' ' }).blocked).toBe(true);
    expect(reviewEdition(model, { ...edition, about: '[insert bio]' })).toMatchObject({ blocked: false, placeholders: true });
  });
});

describe('generated editions', () => {
  it('stores an EPUB mimetype first and keeps XML safe, linked, styled and private', async () => {
    const buf = await buildEpub(model, edition);
    expect(buf.readUInt16LE(8)).toBe(0);
    expect(buf.readUInt16LE(28)).toBe(0);
    expect(buf.toString('ascii', 30, 58)).toBe('mimetypeapplication/epub+zip');
    const zip = await JSZip.loadAsync(buf, { checkCRC32: true });
    const opf = await zip.file('EPUB/package.opf')!.async('text');
    expect(opf).toContain('Luz &amp; sal');
    expect(opf).toContain('<dc:language>es</dc:language>');
    expect(opf).not.toContain('private@example.com');
    const nav = await zip.file('EPUB/contents.xhtml')!.async('text');
    for (const id of sectionsFor(model, edition).map(s => s.id)) {
      expect(zip.file('EPUB/' + id + '.xhtml')).toBeTruthy();
      expect(opf).toContain('idref="' + id + '"');
      if (id !== 'contents') expect(nav).toContain('href="' + id + '.xhtml"');
    }
    const first = await zip.file('EPUB/ch1.xhtml')!.async('text');
    expect(first).toContain('<em><strong>¡Mar!</strong></em><br/>&lt;light&gt;');
    expect(first).toContain('CAPÍTULO 1');
  });

  it('keeps the EPUB reader menu when visible contents and title are disabled', async () => {
    const zip = await JSZip.loadAsync(await buildEpub(model, { ...edition, contents: false, titlePage: false }));
    const opf = await zip.file('EPUB/package.opf')!.async('text');
    expect(zip.file('EPUB/title.xhtml')).toBeNull();
    expect(opf).toContain('properties="nav"');
    expect(opf).not.toContain('idref="contents"');
  });

  it('writes a Word book with the selected trim, navigation, public byline and emphasis', async () => {
    const zip = await JSZip.loadAsync(await buildManuscriptDocx(model));
    const xml = await zip.file('word/document.xml')!.async('text');
    expect(xml).toContain('w:w="8640"');
    expect(xml).toContain('w:h="12960"');
    expect(xml).toContain('w:anchor="ch1"');
    expect(xml).toContain('Luz López');
    expect(xml).not.toContain('Private Road');
    expect(xml).toContain('<w:br/>');
    expect(xml).toContain('<w:i/>');
  });

  it('keeps each contents link with its row across page boundaries', async () => {
    const pocket = { ...edition, trim: 'pocket' as const, language: 'en' as const, about: '', epigraph: '', copyright: '' };
    const book = buildManuscriptModel({ ...input,
      chapters: Array.from({ length: 20 }, (_, i) => ({ title: 'The Ledger — ' + (i + 1), content: 'At nine.' })),
      options: { titlePage: true, edition: pocket },
    });
    const pdf = (await buildManuscriptPdf(book)).toString('latin1');
    const links = Array.from(pdf.matchAll(/\/D \((ch\d+|acknowledgments)\)/g), hit => hit[1]);
    expect(links).toEqual([...book.chapters.map((_, i) => 'ch' + (i + 1)), 'acknowledgments']);
  });

  it('embeds the print font, page size and a destination per section in a PDF', async () => {
    const pdf = (await buildManuscriptPdf(model)).toString('latin1');
    expect(pdf).toContain('/MediaBox [0 0 432 648]');
    expect(pdf).toContain('/FontFile2');
    expect(pdf).toContain('/Outlines');
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(9);
  });
});
