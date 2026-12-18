// Keep text in the browser and preserve the order the writer reviewed.
export type TextSection = { title: string; text: string };
const heading = /^(?:chapter|cap[ií]tulo)\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)(?:[.:\-–—\s]|$)/iu;
const markdown = /^#{1,2}\s+(.+)$/;

export function textSections(file: string, source: string): TextSection[] {
  const result: TextSection[] = [];
  let title = file.replace(/\.(md|txt)$/i, '') || file;
  let body: string[] = [];
  let header = '';
  function flush() {
    while (body.length && body[body.length - 1] === '') body.pop();
    const first = body.findIndex(line => line !== '');
    const text = first === -1 ? '' : body.slice(first).join('\n');
    if (result.length >= 1000) throw new RangeError();
    if (text.trim()) result.push({ title, text });
    // A heading without a body may be a dedication or the entire file.
    else if (header) result.push({ title, text: header });
    body = [];
  }
  for (const line of source.replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    const trimmed = line.trim();
    const md = /\.md$/i.test(file) ? markdown.exec(trimmed)?.[1] : '';
    if (trimmed.length <= 250 && (md || heading.test(trimmed))) {
      flush();
      header = line;
      title = md || trimmed;
    } else {
      body.push(line);
    }
  }
  flush();
  return result;
}

export async function readManuscript(files: File[]) {
  if (files.reduce((sum, file) => sum + file.size, 0) > 10 * 1024 * 1024) throw new RangeError();
  const sections: TextSection[] = [];
  for (const file of files) {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    const parts = textSections(file.name, source);
    if (source.includes('\0') || !parts.length) throw new Error('Invalid text');
    if (parts.length + sections.length > 1000 || parts.some(p => p.text.length > 1_500_000)) throw new RangeError();
    sections.push(...parts);
  }
  return sections;
}
