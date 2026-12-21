export type IssueSeverity = 'low' | 'medium' | 'high';
export type IssueCategory = 'awkward-phrase' | 'pacing' | 'dialogue' | 'repetition' | 'passive-voice';

export interface ProseIssue {
  category: IssueCategory;
  severity: IssueSeverity;
  message: string;
  suggestion: string;
  startIndex: number;
  endIndex: number;
  text: string;
}

const WEAK_PHRASES = [
  'there was', 'there were', 'there is', 'there are',
  'started to', 'began to', 'proceeded to',
  'in order to', 'due to the fact',
];

const OVERUSED_WORDS = /\b(?:very|really|just|quite|rather|somewhat|basically|literally)\b/gi;

const PASSIVE_PATTERN = /\b(was|were|been|being|is|are)\s+([\w]+ed|[\w]+en|[\w]+t)\b/gi;

export function analyzeText(text: string): ProseIssue[] {
  if (!text.trim()) return [];
  const issues: ProseIssue[] = [];

  const lower = text.toLowerCase();
  // Awkward phrases
  for (const phrase of WEAK_PHRASES) {
    let idx = lower.indexOf(phrase);
    while (idx !== -1) {
      issues.push({
        category: 'awkward-phrase',
        severity: 'low',
        message: `"${phrase}" weakens the prose.`,
        suggestion: `Rephrase to be more direct.`,
        startIndex: idx,
        endIndex: idx + phrase.length,
        text: text.slice(idx, idx + phrase.length),
      });
      idx = lower.indexOf(phrase, idx + 1);
    }
  }

  // Collect exact offsets in one pass. Never interpret manuscript text as a pattern.
  const repeats = new Map<string, RegExpMatchArray[]>();
  for (const hit of text.matchAll(OVERUSED_WORDS)) {
    const word = hit[0].toLowerCase();
    const list = repeats.get(word);
    if (list) list.push(hit);
    else repeats.set(word, [hit]);
  }
  for (const [word, matches] of repeats) {
    if (matches.length >= 3) {
      // Report on 3rd+ occurrence
      for (let i = 2; i < matches.length; i++) {
        const m = matches[i];
        issues.push({
          category: 'repetition',
          severity: 'medium',
          message: `"${word}" used ${matches.length} times — consider varying.`,
          suggestion: `Remove or replace this "${word}".`,
          startIndex: m.index!,
          endIndex: m.index! + word.length,
          text: word,
        });
      }
    }
  }

  // Pacing: paragraphs >200 words = dense
  // Preserve offsets when paragraph separators contain spaces or CRLF.
  const paragraphs = text.matchAll(/(?:^|\r?\n[ \t]*\r?\n)([\s\S]*?)(?=\r?\n[ \t]*\r?\n|$)/g);
  let consecutiveShort = 0;
  for (const paragraph of paragraphs) {
    const para = paragraph[1];
    const offset = paragraph.index + paragraph[0].length - para.length;
    const wc = para.trim().split(/\s+/).filter(Boolean).length;
    if (wc > 200) {
      issues.push({
        category: 'pacing',
        severity: 'medium',
        message: `Paragraph is ${wc} words — may feel dense.`,
        suggestion: 'Consider breaking into shorter paragraphs.',
        startIndex: offset,
        endIndex: offset + para.length,
        text: para.slice(0, 60) + '...',
      });
    }
    if (wc > 0 && wc < 15) {
      consecutiveShort++;
      if (consecutiveShort >= 3) {
        issues.push({
          category: 'pacing',
          severity: 'low',
          message: '3+ consecutive short paragraphs — may feel choppy.',
          suggestion: 'Consider combining some for better rhythm.',
          startIndex: offset,
          endIndex: offset + para.length,
          text: para.slice(0, 60),
        });
        consecutiveShort = 0;
      }
    } else {
      consecutiveShort = 0;
    }
  }

  // Passive voice
  for (const match of text.matchAll(PASSIVE_PATTERN)) {
    issues.push({
      category: 'passive-voice',
      severity: 'low',
      message: `Passive voice: "${match[0]}"`,
      suggestion: 'Consider using active voice.',
      startIndex: match.index,
      endIndex: match.index + match[0].length,
      text: match[0],
    });
  }

  // Dialogue: "said" repetition (4+ in text)
  const saidMatches = [...text.matchAll(/\bsaid\b/gi)];
  if (saidMatches.length >= 4) {
    for (let i = 3; i < saidMatches.length; i++) {
      const m = saidMatches[i];
      issues.push({
        category: 'dialogue',
        severity: 'low',
        message: `"said" used ${saidMatches.length} times — consider dialogue variety.`,
        suggestion: 'Use action beats or vary dialogue tags.',
        startIndex: m.index!,
        endIndex: m.index! + 4,
        text: 'said',
      });
    }
  }

  // Sort by position
  issues.sort((a, b) => a.startIndex - b.startIndex);
  return issues;
}
