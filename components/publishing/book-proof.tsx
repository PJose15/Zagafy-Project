'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import { listed, measures, paragraphStyle, type Edition, type Section } from '@/lib/export/edition';

interface Props {
  book: Edition;
  sections: Section[];
  current: Section;
  choose: (id: string) => void;
}

// A scrollable section proof. Page references are calculated in the PDF
// renderer, never estimated from the browser's text wrapping.
export function BookProof({ book, sections, current, choose }: Props) {
  const t = useTranslations('edition');
  const [large, setLarge] = useState(false);
  const idx = sections.indexOf(current);
  const digital = book.format === 'epub';
  const { width, height, margin, opening } = measures(book);
  const unit = (n: number) => 100 * n / (digital ? 360 : width) + 'cqw';
  const plain = book.layout === 'plain';
  const label = (s: Section) => s.kind === 'title' ? t('titlePage') : s.label;
  const single = current.kind === 'title' || current.kind === 'copyright';
  return <section className="proof" aria-label={t('preview')}>
    <div className="proof-nav">
      <button className="f-icon" aria-label={t('previous')} disabled={!idx}
        onClick={() => choose(sections[idx - 1].id)}><ChevronLeft size={18}/></button>
      <select aria-label={t('section')} value={current.id} onChange={event => choose(event.target.value)}>
        {sections.map(s => <option key={s.id} value={s.id}>{label(s)}</option>)}
      </select>
      <button className="f-icon" aria-label={t('next')} disabled={idx === sections.length - 1}
        onClick={() => choose(sections[idx + 1].id)}><ChevronRight size={18}/></button>
      <button className="f-icon" aria-label={t('zoom')} title={t('zoom')} aria-pressed={large}
        onClick={() => setLarge(!large)}>{large ? <ZoomOut size={19}/> : <ZoomIn size={19}/>}</button>
    </div>
    <div className={'proof-mat' + (digital ? ' digital' : '')}>
      <div className={'proof-paper' + (large ? ' reading-size' : '')} style={{ aspectRatio: digital ? '3/4' : width + '/' + height }}>
        <article key={current.id} tabIndex={0} lang={book.language} aria-label={label(current)}
          style={{ paddingInline: digital ? '8%' : unit(margin), paddingTop: current.centered ? '36%' : digital ? '14%' : unit(52 + opening),
            fontSize: unit(digital ? 15 : single ? current.kind === 'title' ? 17 : 10 : book.size),
            lineHeight: book.leading }}>
          {current.kicker && <div className="proof-kicker" style={{ fontSize: unit(10) }}>{current.kicker}</div>}
          {current.heading && <h2 style={{ textAlign: plain && !current.centered ? 'left' : 'center',
            fontSize: unit(current.kind === 'title' ? 30 : 23) }}>{current.heading}</h2>}
          {!plain && book.format === 'pdf' && ['chapter', 'title'].includes(current.kind) && <div aria-hidden="true" className="proof-rule"/>}
          {current.kind === 'contents' && sections.filter(s => digital ? s.kind !== 'contents' : listed(s)).map(s =>
            <button key={s.id} className="proof-link" onClick={() => choose(s.id)}>{s.label}</button>)}
          {current.paragraphs.map((p, i) => {
            const { indent, space, separator, align } = paragraphStyle(book, current, i);
            return <p key={i} style={{ textIndent: indent ? '1.25em' : 0, marginTop: space ? '.7em' : 0,
              marginBottom: p.sceneBreak ? '.7em' : 0, textAlign: align, fontStyle: current.centered ? 'italic' : undefined }}>
              {p.sceneBreak ? separator : p.runs.map((r, j) => <span key={j} style={{
                fontWeight: r.bold ? 700 : undefined, fontStyle: r.italic ? 'italic' : undefined,
                textDecoration: [r.underline && 'underline', r.strikethrough && 'line-through'].filter(Boolean).join(' '),
              }}>{r.text}</span>)}
            </p>;
          })}
        </article>
      </div>
    </div>
    <p className="proof-caption">{t('preview')} · {t(digital ? 'digitalProof' : 'printProof')}</p>
  </section>;
}
