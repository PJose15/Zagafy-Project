// Descriptive observations, never a quality score. No network, storage or model.
export function measurePassage(text: string) {
  const lines = text.match(/[^.!?…\n]+[.!?…]*/gu) ?? [];
  const sentences = lines.map(s => {
    const words = s.match(/[\p{L}\p{N}][\p{L}\p{N}’'-]*/gu) ?? [];
    return { length: words.length, first: words[0]?.toLowerCase(), text: s.trim() };
  }).filter(s => s.length);
  const starts = new Map<string, number>();
  let longest = sentences[0];
  for (const s of sentences) {
    if (s.first) starts.set(s.first, (starts.get(s.first) ?? 0) + 1);
    if (s.length > longest.length) longest = s;
  }
  const echo = [...starts].filter(([, count]) => count > 1).sort((a, b) => b[1] - a[1])[0];
  return {
    lengths: sentences.map(s => s.length),
    longest: longest?.text ?? '',
    echo: echo ? { word: echo[0], count: echo[1] } : undefined,
  };
}
