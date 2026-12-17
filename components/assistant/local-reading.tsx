'use client';

import { useTranslations } from 'next-intl';
import { measurePassage } from '@/lib/ai/local-reading';
import type { Choice } from '@/lib/ai/reading-sources';

export function LocalReading({ choices, checked }: { choices: Choice[]; checked: string[] }) {
  const t = useTranslations('reading');
  const excerpt = choices.find(c => c.key === 'passage' && checked.includes(c.key)) ?? choices.find(c => c.source.kind === 'chapter');
  const rhythm = measurePassage(excerpt?.source.text ?? '');
  const compare = choices.filter(c => ['rule', 'lore', 'character', 'event', 'place', 'relationship', 'clue', 'loop'].includes(c.source.kind) &&
    (c.reason || checked.includes(c.key)));
  return <div className="local-reading">
    <p>{t('localHint')}</p>
    {rhythm.lengths.length && excerpt ? <>
      <h3>{t('rhythm')}</h3>
      <p>{excerpt.source.title || t('kind.passage')} · {t('lengths')}{excerpt.clipped && ' · ' + t('clipped')}</p>
      <div className="reading-bars" aria-label={t('lengths')}>
        {rhythm.lengths.slice(0, 12).map((n, i) => <span key={i} style={{ height: (26 + 50 * n / Math.max(...rhythm.lengths.slice(0, 12))) + 'px' }}>{n}</span>)}
      </div>
      {rhythm.echo && <p>{t('echo', rhythm.echo)}</p>}
      <blockquote>{rhythm.longest}</blockquote>
      <p>{t('readAloud')}</p>
    </> : <p>{t('writeFirst')}</p>}
    <h3>{t('compare')}</h3>
    {compare.length === 0 && <p>{t('chooseFacts')}</p>}
    {compare.map(({ source: s, key }) => <details key={key}>
      <summary>{s.title}</summary>
      <small>{t('kind.' + s.kind)} · {t('status.' + s.status)}</small>
      <pre>{s.text}</pre><p>{t('compareKind.' + s.kind)}</p>
    </details>)}
  </div>;
}
