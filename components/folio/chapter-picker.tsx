'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Bookmark, ChevronDown, LayoutGrid, List, Search, X } from 'lucide-react';
import { useStory } from '@/lib/store';
import { writeUrl } from '@/lib/folio/bookmark';
import { NewChapter } from './start';

export function ChapterPicker({ current, canLeave }: { current: string; canLeave: () => boolean }) {
  const { state } = useStory();
  const router = useRouter();
  const t = useTranslations('touch');
  const f = useTranslations('folio');
  const nav = useTranslations('nav');
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const query = search.trim().toLocaleLowerCase();
  const rows = open ? state.chapters.map((chapter, index) => ({ chapter, number: index + 1 }))
    .filter(({ chapter, number }) => String(number) === query || chapter.title.toLocaleLowerCase().includes(query)) : [];

  return <>
    <button type="button" className="touch-only chapter-picker" aria-haspopup="dialog" aria-label={t('pick')}
      onClick={() => {
        setSearch('');
        setOpen(true);
        dialog.current?.showModal();
        requestAnimationFrame(() => dialog.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }));
      }}>
      <List size={19}/><span>{f('chapters')}</span><ChevronDown size={14}/>
    </button>
    <dialog className="folio touch-chapters" aria-label={t('pick')} ref={dialog}
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}
      onClose={() => {
        setOpen(false);
        document.getElementById('draft-text')?.dispatchEvent(new Event('zagafy:resume'));
      }}>
      <div className="chapter-sheet">
        <div className="desk-line">
          <h2>{f('chapters')}</h2>
          <button className="f-icon" aria-label={t('close')} onClick={() => dialog.current?.close()}><X size={19}/></button>
        </div>
        {open && <>
          <label><Search size={17}/><input type="search" aria-label={t('find')} placeholder={t('find')}
            value={search} onChange={e => setSearch(e.target.value)} /></label>
          <div className="chapter-results">
            {rows.map(({chapter, number}) => (
              <button key={chapter.id} aria-current={chapter.id === current ? 'page' : undefined}
                onClick={() => {
                  if (chapter.id === current) dialog.current?.close();
                  else if (canLeave()) router.push(writeUrl(chapter.id));
                }}>
                <small>{number}</small>{chapter.title || f('chapter', { number })}
                {chapter.id === current && <Bookmark size={16} fill="currentColor"/>}
              </button>
            ))}
            {!rows.length && <p role="status">{t('empty')}</p>}
          </div>
          <div className="sheet-links">
            <Link href="/outline"><LayoutGrid size={17}/>{nav('outline')}</Link>
            <NewChapter beforeAdd={canLeave}/>
          </div>
        </>}
      </div>
    </dialog>
  </>;
}
