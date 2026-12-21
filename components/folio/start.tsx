'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Feather, FileUp, NotebookPen, Plus } from 'lucide-react';
import { blankChapter, canSetUp } from '@/lib/folio/chapters';
import { useStory } from '@/lib/store';
import { writeUrl } from '@/lib/folio/bookmark';
import { createProject } from '@/lib/projects/projects';
import { useToast } from '@/components/antiquarian/antiquarian-toast';

export function NewBook() {
  const t = useTranslations('folio');
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function create() {
    setBusy(true);
    try {
      await createProject();
      router.push('/?welcome=1');
    } catch {
      toast(t('failed'), 'error');
      setBusy(false);
    }
  }
  return <button disabled={busy} className="f-button" onClick={create}><Plus size={16} />{t('newBook')}</button>;
}

export function NewChapter({ first = false, children, beforeAdd }: {
  first?: boolean; children?: React.ReactNode; beforeAdd?: () => boolean;
}) {
  const { state, saveNow } = useStory();
  const router = useRouter();
  const t = useTranslations('folio');
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  async function add() {
    if (busy || (beforeAdd && !beforeAdd())) return;
    setBusy(true);
    try {
      const chapter = blankChapter(t('chapter', { number: state.chapters.length + 1 }));
      await saveNow({ ...state, chapters: [...state.chapters, chapter] });
      if (first && window.location.pathname === '/write') {
        // The first draft mounts here as soon as it is saved. A second navigation
        // could repeat a pending tool request or override the writer's next move.
        const url = new URL(window.location.href);
        url.searchParams.set('chapter', chapter.id);
        window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      } else router.push(writeUrl(chapter.id));
    } catch {
      toast(t('failed'), 'error');
    } finally {
      setBusy(false);
    }
  }
  const button = (
    <button type={first ? 'submit' : 'button'} className={first ? 'f-button primary' : 'f-icon'} disabled={busy}
      onClick={first ? undefined : add} title={t('add')} aria-label={first ? t('blank') : t('add')}>
      {first ? <><Feather size={18} />{t('blank')}</> : <Plus size={18} />}
    </button>
  );
  return first ? (
    <form onSubmit={e => {
      e.preventDefault();
      void add();
    }}>
      {children}
      {button}
    </form>
  ) : button;
}

export function BeginBook() {
  const t = useTranslations('folio');
  const { state, updateField } = useStory();
  const params = useSearchParams();
  const welcome = params.get('welcome') === '1';
  const requested = params.get('action');
  const action = requested === 'type' || requested === 'focus' ? requested : undefined;
  const a = useTranslations('arrival');
  const fresh = canSetUp(state);
  const d = useTranslations('directory');
  const firstVisit = welcome && fresh;
  const title = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (firstVisit && matchMedia('(pointer: fine) and (min-width: 1101px)').matches) title.current?.focus();
  }, [firstVisit]);
  return (
    <section className="folio desk-page" data-welcome={firstVisit || undefined}>
      <div className="desk-line">
        <h1>{welcome && fresh ? a('welcome') : t('desk')}</h1>
        <Link className="f-button" href="/projects">{t('library')}</Link>
      </div>
      <div className="folio-hero">
        <div>
          <NewChapter first>
            <label className="small-caps">{t('bookTitle')}
              <input className="new-title" enterKeyHint="go" ref={title} value={state.title === 'Untitled Project' ? '' : state.title}
                onChange={e => updateField('title', e.target.value)} placeholder={t('newBook')} />
            </label>
            <p>{action ? d(action === 'type' ? 'beforeType' : 'beforeFocus') : firstVisit ? <>{d('first')} <span className="enter-hint">{d('enter')}</span></> : t('first')}</p>
          </NewChapter>
        </div>
      </div>
      {firstVisit ? <div className="start-paths">
        <Link href="/genesis" aria-label={t('setup')}><NotebookPen size={21} />
          <span>{t('setup')}<small>{d('setupInfo')}</small></span>
        </Link>
        <Link href="/import" aria-label={t('bring')}><FileUp size={21} />
          <span>{t('bring')}<small>{d('importInfo')}</small></span>
        </Link>
      </div> : <div className="begin-links">
        {fresh && <Link className="f-button" href="/genesis"><NotebookPen size={19} />{t('setup')}</Link>}
        <Link className="f-button" href="/import"><FileUp size={19} />{t('bring')}</Link>
      </div>}
    </section>
  );
}
