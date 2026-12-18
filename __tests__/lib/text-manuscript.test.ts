import { expect, it } from 'vitest';
import { readManuscript, textSections } from '@/lib/import/text-manuscript';

it('keeps prefaces, internal paragraph breaks, accents and repeated headings', () => {
  const parts = textSections('Mar.txt', '\uFEFFDedicatoria\r\n\r\nCapítulo II\r\nLuz.\r\n\r\n  Sombra.\r\nCapítulo II\r\nOtra voz.');
  expect(parts).toEqual([
    { title: 'Mar', text: 'Dedicatoria' },
    { title: 'Capítulo II', text: 'Luz.\n\n  Sombra.' },
    { title: 'Capítulo II', text: 'Otra voz.' },
  ]);
});

it('keeps the chosen file order and treats Markdown syntax in the body as text', async () => {
  expect(await readManuscript([
    new File(['## Start\n**Light**\n### A note'], 'B.md'),
    new File(['It was dark.'], 'A.txt'),
  ])).toEqual([
    { title: 'Start', text: '**Light**\n### A note' },
    { title: 'A', text: 'It was dark.' },
  ]);
});

it('rejects a whole batch with unreadable or empty files instead of silently skipping prose', async () => {
  for (const invalid of ['\0', '   ', new Uint8Array([0xff])]) {
    await expect(readManuscript([new File(['good'], 'A.txt'), new File([invalid], 'B.txt')])).rejects.toThrow();
  }
  expect(() => textSections('A.md', '# X\nText\n'.repeat(1001))).toThrow(RangeError);
});
