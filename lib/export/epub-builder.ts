import { randomUUID } from 'node:crypto';
import JSZip from 'jszip';
import { paragraphStyle, sectionsFor, type Edition, type Section } from './edition';
import type { ExportRun, ManuscriptModel } from './manuscript-model';

// All author-supplied strings are text. Navigation and filenames use generated ids.
function xml(value: string) {
  const safe = Array.from(value).filter(c => {
    const n = c.codePointAt(0)!;
    return n === 9 || n === 10 || n === 13 || (n >= 32 && n <= 0xd7ff) ||
      (n >= 0xe000 && n <= 0xfffd) || n >= 0x10000;
  });
  return safe.join('')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

function inline(r: ExportRun) {
  let markup = xml(r.text).replace(/\r?\n/g, '<br/>');
  if (r.bold) markup = '<strong>' + markup + '</strong>';
  if (r.italic) markup = '<em>' + markup + '</em>';
  if (r.underline) markup = '<u>' + markup + '</u>';
  if (r.strikethrough) markup = '<s>' + markup + '</s>';
  return markup;
}

function xhtml(lang: string, title: string, body: string) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}">
<head><title>${xml(title)}</title><link rel="stylesheet" type="text/css" href="book.css"/></head>
<body>${body}</body></html>`;
}

function page(s: Section, e: Edition) {
  const lines = s.paragraphs.map((p, i) => {
    const { align, space, indent, separator } = paragraphStyle(e, s, i);
    if (p.sceneBreak) return `<p class="separator">${xml(separator)}</p>`;
    return `<p class="${align}${indent ? ' indent' : ''}${space ? ' space' : ''}">${p.runs.map(inline).join('')}</p>`;
  });
  const number = s.kicker ? `<p class="number">${xml(s.kicker)}</p>` : '';
  const heading = s.heading ? `<h1>${xml(s.heading)}</h1>` : '';
  return xhtml(e.language, s.label, `<section class="${s.kind}">${number}${heading}${lines.join('\n')}</section>`);
}

export async function buildEpub(model: ManuscriptModel, e: Edition) {
  const zip = new JSZip();
  // EPUB's first local file header must be the uncompressed mimetype.
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  function put(path: string, content: string) {
    zip.file(path, content, { createFolders: false });
  }
  put('META-INF/container.xml', `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
  put('EPUB/book.css', `body{font-family:serif;line-height:${e.leading};margin:5%}
h1{font-size:1.7em;margin:0 0 1.3em;line-height:1.18;break-after:avoid}
p{margin:0;orphans:2;widows:2}.indent{text-indent:1.25em}.space{margin-top:.7em}
.number{font-size:.85em;letter-spacing:.16em;margin:0 0 1em;break-after:avoid}
.title,.dedication,.epigraph{margin-top:22%;text-align:center}.title h1{font-size:2.1em}
.chapter{margin-top:${e.layout === 'plain' ? 2 : 12}%}
h1,.number{text-align:${e.layout === 'plain' ? 'left' : 'center'}}.title h1{text-align:center}
.center,.separator{text-align:center}.right{text-align:right}.left{text-align:left}.justify{text-align:justify}
.separator{margin:1em 0;white-space:pre;break-after:avoid}nav ol{list-style:none;padding:0}nav li{margin:.6em 0}`);
  const sections = sectionsFor(model, e);
  const items = sections.filter(s => s.kind !== 'contents');
  const nav = items.map(s => `<li><a href="${s.id}.xhtml">${xml(s.label)}</a></li>`);
  const contents = e.language === 'es' ? 'Índice' : 'Contents';
  put('EPUB/contents.xhtml', xhtml(e.language, contents,
    `<nav epub:type="toc" id="toc"><h1>${contents}</h1><ol>${nav.join('')}</ol></nav>`));
  for (const s of items) put('EPUB/' + s.id + '.xhtml', page(s, e));

  // The reader menu must exist even if the author hides the contents page.
  const manifest = items.map(s => `<item id="${s.id}" href="${s.id}.xhtml" media-type="application/xhtml+xml"/>`);
  const spine = sections.map(s => `<itemref idref="${s.id}"/>`);
  const modified = new Date().toISOString().slice(0, 19) + 'Z';
  put('EPUB/package.opf', `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="identifier">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="identifier">urn:uuid:${randomUUID()}</dc:identifier>
<dc:title>${xml(model.title)}</dc:title>
${model.author.name ? '<dc:creator>' + xml(model.author.name) + '</dc:creator>' : ''}
<dc:language>${e.language}</dc:language>
<meta property="dcterms:modified">${modified}</meta>
</metadata>
<manifest><item id="css" href="book.css" media-type="text/css"/>
<item id="contents" href="contents.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${manifest.join('\n')}</manifest><spine>${spine.join('\n')}</spine></package>`);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
