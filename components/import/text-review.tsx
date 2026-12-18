'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useStory, type Chapter } from '@/lib/store';
import { isLexicalJson, plaintextToLexicalJson } from '@/lib/editor/serialization';
import type { TextSection } from '@/lib/import/text-manuscript';

export function TextReview({ parts, title, cancel, done }: {
  parts: TextSection[]; title: string; cancel: () => void; done: (id: string, count: number) => void;
}) {
  const t = useTranslations('importPage');
  const { state, restoreBook } = useStory();
  const [sections, setSections] = useState(() => parts.map(p => ({ ...p, include: true })));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const selected = sections.filter(section => section.include);
  function change(index: number, patch: { include?: boolean; title?: string }) {
    setSections(items => items.map((item, i) => i === index ? { ...item, ...patch } : item));
  }
  async function commit() {
    if (busy || !selected.length) return;
    setBusy(true);
    setFailed(false);
    try {
      const chapters: Chapter[] = selected.map(section => ({
        id: crypto.randomUUID(), title: section.title.trim(), summary: '',
        content: isLexicalJson(section.text) ? plaintextToLexicalJson(section.text) : section.text,
        source: 'manuscript', canonStatus: 'draft',
      }));
      // The protected transaction also saves a pre-import recovery point.
      await restoreBook({ ...state,
        title: !state.chapters.length && state.title === 'Untitled Project' ? title : state.title,
        chapters: [...state.chapters, ...chapters],
      });
      done(chapters[0].id, chapters.length);
    } catch {
      setBusy(false);
      setFailed(true);
    }
  }
  return <section className="folio space-y-5">
    <h2 className="text-3xl font-serif">{t('textReview')}</h2>
    <p>{t('textNote')}</p>
    {sections.map((section, index) => <fieldset key={index} disabled={busy}
      className="bg-parchment-100 rounded border border-sepia-400 p-4 space-y-3 min-w-0">
      <label className="flex items-center gap-3 min-h-11">
        <input type="checkbox" checked={section.include} onChange={e => change(index, { include: e.target.checked })}/>
        {t('include', { n: index + 1 })}
      </label>
      <input aria-label={t('sectionName', { n: index + 1 })} value={section.title}
        className="block w-full text-xl font-serif p-2 bg-parchment-200 rounded"
        maxLength={500} disabled={!section.include} onChange={e => change(index, { title: e.target.value })}/>
      <p className="line-clamp-3 whitespace-pre-line break-words">{section.text.slice(0, 350)}</p>
    </fieldset>)}
    {failed && <p role="alert">{t('textSaveError')}</p>}
    <div className="flex gap-3 flex-wrap">
      <button className="f-button" onClick={cancel} disabled={busy}>{t('backFiles')}</button>
      <button className="f-button primary" onClick={commit}
        disabled={busy || !selected.length || selected.some(s => !s.title.trim())}>
        {t('saveText', { count: selected.length })}
      </button>
    </div>
  </section>;
}
