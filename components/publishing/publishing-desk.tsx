'use client';

import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  ArrowLeft, ArrowRight, BookOpen, Check, CircleAlert, Download, FileText, LibraryBig,
  Mail, Printer, Settings2, ScrollText, ClipboardCheck,
} from 'lucide-react';
import { useStory } from '@/lib/store';
import { writeUrl } from '@/lib/folio/bookmark';
import {
  chapterName, matter, newEdition, reviewEdition, sectionsFor, type Edition,
} from '@/lib/export/edition';
import { buildManuscriptModel } from '@/lib/export/manuscript-model';
import { requestManuscriptExport } from '@/lib/export/client';
import { SaveMark } from '@/components/protection/save-mark';
import { useToolAction } from '@/hooks/use-tool-action';
import { BookProof } from './book-proof';

const panels = { design: Settings2, pages: ScrollText, review: ClipboardCheck };
type Panel = keyof typeof panels;
const formats = { pdf: Printer, epub: BookOpen, docx: FileText };
const layouts = { classic: '1', roman: 'I', plain: 'Aa' };
const trimNames = { pocket: '5 × 8', trade: '5.5 × 8.5', royal: '6 × 9' };
interface DeskProps { onExtras: () => void }

function Design({ book, change }: { book: Edition; change: (p: Partial<Edition>) => void }) {
  const t = useTranslations('edition');
  const digital = book.format === 'epub';
  return <>
    <fieldset>
      <legend>{t('layout')}</legend>
      <div className="press-choices layouts">
        {(Object.keys(layouts) as (keyof typeof layouts)[]).map(key =>
          <button key={key} aria-pressed={book.layout === key} onClick={() => change({ layout: key })}>
            <span className={'mini ' + key} aria-hidden="true">{layouts[key]}</span>{t(key)}
          </button>)}
      </div>
    </fieldset>
    <div className="press-fields">
      {!digital && <>
        <label>{t('trim')}<select value={book.trim} onChange={e => change({ trim: e.target.value as Edition['trim'] })}>
          {(Object.keys(trimNames) as (keyof typeof trimNames)[]).map(k =>
            <option key={k} value={k}>{trimNames[k]} in</option>)}
        </select></label>
        <label>{t('margins')}<select value={book.generous ? 'wide' : 'normal'} onChange={e => change({ generous: e.target.value === 'wide' })}>
          <option value="normal">{t('normal')}</option><option value="wide">{t('wide')}</option>
        </select></label>
        <label>{t('typeSize')}<select value={book.size} onChange={e => change({ size: Number(e.target.value) as Edition['size'] })}>
          {[11, 12, 13].map(size => <option key={size} value={size}>{size} pt</option>)}
        </select></label>
      </>}
      <label>{t('leading')}<select value={book.leading} onChange={e => change({ leading: Number(e.target.value) as Edition['leading'] })}>
        {[1.25, 1.4, 1.6].map(n => <option key={n} value={n}>{n}</option>)}
      </select></label>
      <label>{t('paragraphs')}<select value={book.paragraphs} onChange={e => change({ paragraphs: e.target.value as Edition['paragraphs'] })}>
        <option value="indent">{t('indent')}</option><option value="space">{t('space')}</option>
      </select></label>
      <label>{t('scene')}<select value={book.scene} onChange={e => change({ scene: e.target.value as Edition['scene'] })}>
        <option value="stars">*　*　*</option><option value="dots">•　•　•</option><option value="original">{t('original')}</option>
      </select></label>
    </div>
    {!digital && <label className="press-check"><input type="checkbox" checked={book.pageNumbers}
      onChange={e => change({ pageNumbers: e.target.checked })}/>{t('numbers')}</label>}
    <p className="press-hint">{t(book.format + 'Hint')}</p>
  </>;
}

export function PublishingDesk({ onExtras }: DeskProps) {
  const { state, updateField, saveNow, saveStatus } = useStory();
  const t = useTranslations('edition');
  const errors = useTranslations('exportDialog');
  const book = state.edition ?? newEdition(state);
  const [panel, setPanel] = useState<Panel>('design');
  const [preview, choose] = useState('ch1');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const controls = useRef<HTMLDivElement>(null);
  const chapters = useMemo(() => state.chapters.filter(ch => ch.canonStatus !== 'discarded'), [state.chapters]);
  const included = useMemo(() => chapters.filter(ch => !book.excluded.includes(ch.id)), [chapters, book.excluded]);
  // Parse manuscript prose only when the selection, text, or language changes.
  const parsed = useMemo(() => buildManuscriptModel({
    title: '', author: { name: '' }, options: { titlePage: false },
    chapters: included.map((ch, i) => ({ title: ch.title.trim() || chapterName(book.language, i + 1), content: ch.content })),
  }), [included, book.language]);
  const model = { ...parsed, title: book.title.trim() || t('untitled'), author: { name: book.byline.trim() } };
  const sections = sectionsFor(model, book);
  const section = sections.find(s => s.id === preview) ?? sections.find(s => s.kind === 'chapter') ?? sections[0];
  const checks = panel === 'review' ? reviewEdition(model, book) : null;
  const oversized = included.reduce((n, ch) => n + ch.content.length, 0) > 8_000_000;
  const blocked = checks?.blocked || oversized;
  const selected = new Set(included.map(ch => ch.id));

  function change(patch: Partial<Edition>) {
    setNotice(''); setFailure('');
    updateField('edition', { ...book, ...patch });
  }
  function show(next: Panel) {
    setPanel(next);
    setFailure(''); setNotice('');
    // Move focus with the panel switch. Deferring it would steal keystrokes
    // from a field the author already reached before the next paint.
    const target = controls.current;
    target?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (!target || document.activeElement !== target) return;
      const top = target.getBoundingClientRect().top;
      if (top < 0 || top > window.innerHeight / 2) target.scrollIntoView({ block: 'start' });
    });
  }

  useToolAction('review', () => show('review'));

  async function download() {
    if (busy || !checks || blocked) return;
    setBusy(true); setFailure(''); setNotice('');
    try {
      // Only public metadata and selected prose travel to the export endpoint.
      // The request is a snapshot of this review, independent of later edits.
      if (saveStatus === 'saving') await saveNow();
      const result = await requestManuscriptExport({
        format: book.format, title: model.title, author: model.author,
        options: { titlePage: book.titlePage, edition: { ...book, excluded: [] } },
        chapters: included.map((ch, i) => ({ title: model.chapters[i].title, content: ch.content })),
      });
      if (result.ok) setNotice(t('done', { format: book.format.toUpperCase() }));
      else if (result.code === 'network') setFailure(errors('errorNetwork'));
      else if (result.code === 'rate_limited') setFailure(errors('errorRateLimited'));
      else if (result.code === 'interrupted') setFailure(errors('errorInterrupted'));
      else setFailure(result.status === 413 ? t('tooLarge') : errors('errorHttp', { status: result.status ?? 500 }));
    } catch { setFailure(t('failed')); }
    finally { setBusy(false); }
  }

  function pages() {
    return <>
      <label>{t('title')}<input value={book.title} maxLength={500}
        onChange={e => { change({ title: e.target.value }); if (book.titlePage) choose('title'); }}/></label>
      <div className="press-fields">
        <label>{t('byline')}<input value={book.byline} maxLength={200}
          onChange={e => { change({ byline: e.target.value }); if (book.titlePage) choose('title'); }}/></label>
        <label>{t('language')}<select value={book.language} onChange={e => change({ language: e.target.value as Edition['language'] })}>
          <option value="en">English</option><option value="es">Español</option>
        </select></label>
      </div>
      <p className="press-hint">{t('public')}</p>
      <div className="press-fields">{(['titlePage', 'contents'] as const).map(key =>
        <label key={key} className="press-check"><input type="checkbox" checked={book[key]}
          onChange={e => { change({ [key]: e.target.checked }); choose(e.target.checked ? (key === 'titlePage' ? 'title' : key) : 'ch1'); }}/>{t(key)}</label>)}</div>
      <details className="press-details">
        <summary>{t('chapters')} <span>{included.length} / {chapters.length}</span></summary>
        <div className="desk-line">
          <button className="practice-link" onClick={() => change({ excluded: [] })}>{t('all')}</button>
          <Link href="/manuscript" className="practice-link">{t('order')} →</Link>
        </div>
        {book.layout !== 'plain' && <p className="press-hint">{t('renumber')}</p>}
        <div className="press-chapters">
          {chapters.map((ch, i) => <div key={ch.id}>
            <label className="press-check">
              <input type="checkbox" checked={selected.has(ch.id)} onChange={e => {
                const exclude = new Set(book.excluded);
                if (e.target.checked) exclude.delete(ch.id); else exclude.add(ch.id);
                change({ excluded: chapters.filter(c => exclude.has(c.id)).map(c => c.id) });
                choose('ch' + Math.max(1, chapters.slice(0, i + 1).filter(c => !exclude.has(c.id)).length));
              }}/>
              {ch.title || chapterName(book.language, i + 1)}
            </label>
            <Link href={writeUrl(ch.id)} className="practice-link">{t('edit')}</Link>
          </div>)}
        </div>
      </details>
      {(['front', 'back'] as const).map((side, i) => {
        const keys = i ? matter.slice(3) : matter.slice(0, 3);
        return <details key={side} className="press-details">
          <summary>{t(side)} <span>{keys.filter(k => book[k].trim()).length}</span></summary>
          <p className="press-hint">{t('omit')}</p>
          {keys.map(k => <label key={k}>{t(k)}
            <textarea rows={3} maxLength={20000} value={book[k]} onFocus={() => { if (book[k].trim()) choose(k); }}
              onChange={e => { change({ [k]: e.target.value }); choose(k); }}/>
          </label>)}
        </details>;
      })}
    </>;
  }

  function review() {
    if (!checks) return null;
    const warnings = !book.byline.trim() || checks.placeholders || !!checks.unusual || !!checks.unfinished.length || !!checks.repeated.length;
    return <>
      <h2>{t('review')}</h2>
      <p className="press-byline">{model.title}{book.byline.trim() && ' · ' + book.byline.trim()}</p>
      <div className="press-review">
        <p className="press-summary">{blocked || warnings ? <CircleAlert size={18}/> : <Check size={18}/>}
          {t(blocked ? 'resolve' : warnings ? 'look' : 'passed')}</p>
        {!book.title.trim() && <button onClick={() => show('pages')}>{t('needTitle')} →</button>}
        {!book.byline.trim() && <button onClick={() => show('pages')}>{t('anonymous')} →</button>}
        {!included.length && <button onClick={() => show('pages')}>{t('needChapter')} →</button>}
        {(oversized || checks.tooLarge) && <button onClick={() => show('pages')}>{t('tooLarge')} →</button>}
        {(['empty', 'repeated', 'unfinished'] as const).map(key => checks[key].map(i =>
          <Link key={key + i} href={writeUrl(included[i].id)}>{t(key)} · {model.chapters[i].title} →</Link>))}
        {checks.placeholders && <button onClick={() => show('pages')}>{t('placeholder')} →</button>}
        {checks.unusual && <p>{t('glyphs', { letters: checks.unusual })}</p>}
        {chapters.length > included.length && <button onClick={() => show('pages')}>
          {t('excluded', { count: chapters.length - included.length })} →</button>}
      </div>
      <ol className="press-order" aria-label={t('orderList')}>
        {sections.map((s, i) => <li key={s.id}><button onClick={() => choose(s.id)} aria-pressed={section?.id === s.id}>
          <span>{i + 1}</span>{s.kind === 'title' ? t('titlePage') : s.label}
        </button></li>)}
      </ol>
      <p className="press-hint">{t('review' + book.format)}</p>
      <label>{t('filename')}<span className="press-filename"><input value={book.filename} maxLength={80}
        placeholder={model.title} onChange={e => change({ filename: e.target.value })}/><span>.{book.format}</span></span></label>
      <p className="press-hint">{t('privacy')}</p>
      <button className="f-button primary" disabled={busy || !!blocked} onClick={download}><Download size={16}/>
        {busy ? t('working') : t('download', { format: book.format.toUpperCase() })}</button>
    </>;
  }

  return <div className="folio desk-page press">
    <div className="desk-line">
      <Link href="/write" className="practice-link"><ArrowLeft size={15}/>{t('return')}</Link>
      <SaveMark/>
    </div>
    <header className="desk-line">
      <div><div className="small-caps">{t('counts', { chapters: included.length, words: model.totalWordCount })}</div>
        <h1>{t('desk')}</h1></div>
      <div className="press-actions">
        <button className="f-button" onClick={onExtras} disabled={busy}><Mail size={16}/>{t('pitch')}</button>
        {panel !== 'review' && !!chapters.length && <button className="f-button primary" onClick={() => show('review')}>
          {t('finish')}<ArrowRight size={16}/></button>}
      </div>
    </header>
    {!chapters.length ? <div className="history-empty"><LibraryBig size={36}/><h2>{t('noBook')}</h2>
      <p>{t('emptyDesk')}</p><Link className="f-button primary" href="/write">{t('return')}</Link>
    </div> : <div className="press-grid">
      {section ? <BookProof book={book} sections={sections} current={section} choose={choose}/> :
        <div className="history-empty">{t('needChapter')}<button className="f-button" onClick={() => show('pages')}>{t('pages')}</button></div>}
      <div className="press-controls" ref={controls} tabIndex={-1}>
        <fieldset disabled={busy} className="press-options">
          <legend className="sr-only">{t('options')}</legend>
          <div className="press-tabs">
            {(Object.keys(panels) as Panel[]).map(key => {
              const Icon = panels[key];
              return <button key={key} aria-pressed={panel === key} onClick={() => show(key)}><Icon size={16}/>{t(key)}</button>;
            })}
          </div>
          {panel !== 'pages' && <fieldset>
            <legend>{t('format')}</legend><div className="press-choices">
              {(Object.keys(formats) as Edition['format'][]).map(key => {
                const Icon = formats[key];
                return <button key={key} aria-pressed={book.format === key} onClick={() => change({ format: key })}>
                  <Icon size={18}/>{t(key)}</button>;
              })}
            </div>
          </fieldset>}
          {panel === 'design' && <Design book={book} change={patch => {
            change(patch);
            if (patch.layout) choose('ch1');
          }}/>}
          {panel === 'pages' && pages()}
          {panel === 'review' && review()}
          {panel !== 'review' && <button className="f-button" onClick={() => show(panel === 'design' ? 'pages' : 'review')}>
            {t(panel === 'design' ? 'nextPages' : 'finish')}<ArrowRight size={15}/></button>}
        </fieldset>
        <div role="alert">{failure}</div><div role="status">{notice}</div>
      </div>
    </div>}
  </div>;
}
