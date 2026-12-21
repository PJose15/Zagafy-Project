import type { ExportParagraph, ManuscriptModel } from './manuscript-model';

export const trims = { pocket: [360, 576], trade: [396, 612], royal: [432, 648] } as const;
export const matter = ['copyright', 'dedication', 'epigraph', 'acknowledgments', 'about'] as const;
export type Matter = typeof matter[number];
export type BookFormat = 'pdf' | 'epub' | 'docx';
export interface Edition extends Record<Matter, string> {
  title: string;
  byline: string;
  language: 'en' | 'es';
  format: BookFormat;
  trim: keyof typeof trims;
  size: 11 | 12 | 13;
  leading: 1.25 | 1.4 | 1.6;
  layout: 'classic' | 'roman' | 'plain';
  paragraphs: 'indent' | 'space';
  scene: 'stars' | 'dots' | 'original';
  generous: boolean;
  pageNumbers: boolean;
  titlePage: boolean;
  contents: boolean;
  excluded: string[];
  filename: string;
}

export function newEdition(book: { title: string; author_name: string; language: string }): Edition {
  return {
    title: book.title === 'Untitled Project' ? '' : book.title, byline: book.author_name || '',
    language: /^(es|español|spanish)$/i.test(book.language) ? 'es' : 'en',
    format: 'pdf', trim: 'royal', size: 12, leading: 1.4, layout: 'classic', scene: 'stars',
    paragraphs: 'indent', generous: false, pageNumbers: true, titlePage: true, contents: true,
    copyright: '', dedication: '', epigraph: '', acknowledgments: '', about: '', excluded: [], filename: '',
  };
}

export function isEdition(data: unknown): data is Edition {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const e = data as Edition;
  const valid = (s: unknown, length: number) => typeof s === 'string' && s.length <= length;
  return valid(e.title, 500) && valid(e.byline, 200) && valid(e.filename, 80) &&
    ['en', 'es'].includes(e.language) && ['pdf', 'epub', 'docx'].includes(e.format) &&
    typeof e.trim === 'string' && Object.hasOwn(trims, e.trim) && [11, 12, 13].includes(e.size) &&
    [1.25, 1.4, 1.6].includes(e.leading) && ['classic', 'roman', 'plain'].includes(e.layout) &&
    ['stars', 'dots', 'original'].includes(e.scene) && ['indent', 'space'].includes(e.paragraphs) &&
    [e.generous, e.pageNumbers, e.titlePage, e.contents].every(v => typeof v === 'boolean') &&
    matter.every(key => valid(e[key], 20000)) && Array.isArray(e.excluded) &&
    e.excluded.length <= 1000 && e.excluded.every(id => valid(id, 500));
}

const names = {
  en: { copyright: 'Copyright', dedication: 'Dedication', epigraph: 'Epigraph', contents: 'Contents',
    acknowledgments: 'Acknowledgments', about: 'About the author', chapter: 'Chapter' },
  es: { copyright: 'Derechos de autor', dedication: 'Dedicatoria', epigraph: 'Epígrafe', contents: 'Índice',
    acknowledgments: 'Agradecimientos', about: 'Sobre el autor', chapter: 'Capítulo' },
};

export function chapterName(language: Edition['language'], number: number) {
  return names[language].chapter + ' ' + number;
}

function roman(n: number) {
  let result = '';
  for (const [value, glyph] of [[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],
    [10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']] as const) {
    while (n >= value) { result += glyph; n -= value; }
  }
  return result;
}

export interface Section {
  id: string;
  kind: 'title' | Matter | 'contents' | 'chapter';
  label: string;
  heading: string;
  kicker: string;
  centered: boolean;
  paragraphs: ExportParagraph[];
}

export function sectionsFor(model: ManuscriptModel, e: Edition): Section[] {
  const sections: Section[] = [];
  function add(kind: Section['kind'], label: string, heading: string, centered: boolean, text = '') {
    sections.push({
      id: kind, kind, label, heading, kicker: '', centered,
      paragraphs: text.trim().split(/\r?\n/).filter(line => line.trim()).map(line => ({
        runs: [{ text: line }], align: centered ? 'center' : 'left', sceneBreak: false,
      })),
    });
  }
  if (e.titlePage) add('title', model.title, model.title, true, model.author.name);
  function insert(key: Matter) {
    if (!e[key].trim()) return;
    const centered = key === 'dedication' || key === 'epigraph';
    const label = names[e.language][key];
    add(key, label, centered || key === 'copyright' ? '' : label, centered, e[key]);
  }
  insert('copyright');
  insert('dedication');
  insert('epigraph');
  if (e.contents) add('contents', names[e.language].contents, names[e.language].contents, false);
  model.chapters.forEach((ch, i) => {
    const number = chapterName(e.language, i + 1);
    const numbered = /^(?:chapter|capítulo)\s+\d+$/i.test(ch.title);
    const kicker = e.layout === 'plain' || numbered ? '' : e.layout === 'roman' ? roman(i + 1) : number.toUpperCase();
    // Apply numbering after the author has ordered and selected the edition.
    // Title-only editions preserve even a deliberately out-of-sequence title.
    const renumber = numbered && e.layout !== 'plain';
    const label = renumber ? number : ch.title;
    const heading = renumber && e.layout === 'roman' ? roman(i + 1) : label;
    sections.push({ id: 'ch' + (i + 1), kind: 'chapter', label, heading, kicker,
      centered: false, paragraphs: ch.paragraphs });
  });
  insert('acknowledgments');
  insert('about');
  return sections;
}

export function listed(s: Section) {
  return s.kind === 'chapter' || s.kind === 'acknowledgments' || s.kind === 'about';
}

export function paragraphStyle(e: Edition, s: Section, index: number) {
  const p = s.paragraphs[index];
  const first = !index || s.paragraphs[index - 1].sceneBreak;
  const indent = !first && !p.sceneBreak && e.paragraphs === 'indent' && ['left', 'justify'].includes(p.align);
  const space = p.sceneBreak || (!first && e.paragraphs === 'space');
  const separator = e.scene === 'original' ? p.runs.map(r => r.text).join('') :
    e.scene === 'stars' ? '*   *   *' : '•   •   •';
  return { indent, space, separator, align: p.sceneBreak ? 'center' as const : p.align };
}

export function measures(e: Edition) {
  const [width, height] = trims[e.trim];
  const margin = e.generous ? 60 : 48;
  return { width, height, margin, opening: e.layout === 'plain' ? 12 : 42 };
}

export function reviewEdition(model: ManuscriptModel, edition: Edition) {
  const seen = new Set<string>();
  const empty: number[] = [], repeated: number[] = [], unfinished: number[] = [];
  const markers = /\b(?:TODO|FIXME|TBD|TK)\b|\[(?:insert|pendiente|completar)\b/i;
  const unusual = new Set<string>();
  function inspect(text: string) {
    if (edition.format !== 'pdf' || unusual.size >= 8) return;
    for (const char of text.normalize('NFC')) {
      if (!/[\u0020-\u007e\u00a0-\u00ff\u0152\u0153\u2010-\u2014\u2018-\u201f\u2022\u2026\u20ac\u2122\s]/u.test(char)) unusual.add(char);
      if (unusual.size >= 8) break;
    }
  }
  model.chapters.forEach((ch, i) => {
    const title = ch.title.trim().toLowerCase();
    if (seen.has(title)) repeated.push(i);
    seen.add(title);
    if (!ch.wordCount) empty.push(i);
    inspect(ch.title);
    let hasMarker = markers.test(ch.title);
    for (const p of ch.paragraphs) {
      const text = p.runs.map(run => run.text).join('');
      inspect(text);
      if (markers.test(text)) hasMarker = true;
    }
    if (hasMarker) unfinished.push(i);
  });
  const other = [edition.title, edition.byline, ...matter.map(key => edition[key])];
  other.forEach(inspect);
  const tooLarge = model.chapters.length > 500;
  const blocked = !edition.title.trim() || !model.totalWordCount || empty.length > 0 || tooLarge;
  return { empty, repeated, unfinished, tooLarge, blocked,
    placeholders: other.some(text => markers.test(text)), unusual: [...unusual].join(' ') };
}
