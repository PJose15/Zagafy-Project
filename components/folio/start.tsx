'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Feather, FileUp, NotebookPen, Plus } from 'lucide-react';
import { useStory, type Chapter } from '@/lib/store';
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
      router.push('/');
    } catch {
      toast(t('failed'), 'error');
      setBusy(false);
    }
  }
  return <button disabled={busy} className="f-button" onClick={create}><Plus size={16} />{t('newBook')}</button>;
}

export function NewChapter({ first = false }: { first?: boolean }) {
  const { state, saveNow } = useStory();
  const router = useRouter();
  const t = useTranslations('folio');
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  async function add() {
    if (busy) return;
    setBusy(true);
    try {
      const chapter: Chapter = {
        id: crypto.randomUUID(), title: t('chapter', { number: state.chapters.length + 1 }),
        content: '', summary: '', canonStatus: 'draft',
      };
      await saveNow({ ...state, chapters: [...state.chapters, chapter] });
      router.push(writeUrl(chapter.id));
    } catch {
      toast(t('failed'), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <button className={first ? 'f-button primary' : 'f-icon'} disabled={busy}
      onClick={add} title={t('add')} aria-label={first ? t('blank') : t('add')}>
      {first ? <><Feather size={18} />{t('blank')}</> : <Plus size={18} />}
    </button>
  );
}

export function BeginBook() {
  const t = useTranslations('folio');
  const { state, updateField } = useStory();
  const fresh = !state.synopsis && !state.characters.length && !state.world_bible.length;
  return (
    <section className="folio desk-page">
      <div className="desk-line">
        <h1>{t('desk')}</h1>
        <Link className="f-button" href="/projects">{t('library')}</Link>
      </div>
      <div className="folio-hero">
        <div>
          <label className="small-caps">{t('bookTitle')}
            <input className="new-title" value={state.title === 'Untitled Project' ? '' : state.title}
              onChange={e => updateField('title', e.target.value)} placeholder={t('newBook')} />
          </label>
          <p>{t('first')}</p>
          <NewChapter first />
        </div>
      </div>
      <div className="begin-links">
        {fresh && <Link className="f-button" href="/genesis"><NotebookPen size={19} />{t('setup')}</Link>}
        <Link className="f-button" href="/import"><FileUp size={19} />{t('bring')}</Link>
      </div>
    </section>
  );
}
