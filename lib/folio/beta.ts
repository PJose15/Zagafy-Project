// Only these explicit answers belong in a beta file. Never serialize a
// workspace, account, browser location, or editor selection alongside them.
export const activities = ['start', 'write', 'comfort', 'reference', 'organize', 'resume', 'protect', 'publish', 'other'] as const;
export const outcomes = ['alone', 'help', 'blocked'] as const;
export const issues = ['none', 'find', 'unclear', 'comfort', 'place', 'missing', 'other'] as const;
export type Activity = typeof activities[number];
export type Outcome = typeof outcomes[number];
export type Issue = typeof issues[number];
export interface Answer {
  activity: Activity;
  outcome: Outcome;
  issue: Issue;
  comment: string;
}
export interface Report {
  format: 'zagafy-beta-1';
  answers: Answer[];
}
export const emptyReport: Report = { format: 'zagafy-beta-1', answers: [] };

export function readReport(data: unknown): Report | null {
  if (!data || typeof data !== 'object' || !('format' in data) || data.format !== emptyReport.format ||
    !('answers' in data) || !Array.isArray(data.answers) || data.answers.length > activities.length) return null;
  const answers: Answer[] = [];
  for (const row of data.answers) {
    if (!row || !activities.includes(row.activity) || !outcomes.includes(row.outcome) ||
        !issues.includes(row.issue) || typeof row.comment !== 'string' || row.comment.length > 600 ||
        answers.some(a => a.activity === row.activity)) return null;
    answers.push({ activity: row.activity, outcome: row.outcome, issue: row.issue, comment: row.comment });
  }
  return { format: emptyReport.format, answers };
}

export function recordAnswer(report: Report, answer: Answer): Report {
  const others = report.answers.filter(row => row.activity !== answer.activity);
  return { ...emptyReport, answers: [...others, answer] };
}

export function suggestedActivity(path: string): Activity {
  switch (path) {
    case '/': case '/genesis': case '/import': return 'start';
    case '/write': case '/flow': return 'write';
    case '/settings': case '/writing-map': return 'comfort';
    case '/story': case '/characters': case '/bible': case '/timeline': return 'reference';
    case '/manuscript': case '/outline': return 'organize';
    case '/projects': return 'resume';
    case '/versions': return 'protect';
    case '/publishing': return 'publish';
    default: return 'other';
  }
}
