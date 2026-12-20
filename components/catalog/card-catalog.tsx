'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, Download, Feather, History, Library, PenLine, Replace, Search, Timer, X } from 'lucide-react';
import { springs } from '@/lib/animations';
import { useStory } from '@/lib/store';
import { recentChapters, writeUrl } from '@/lib/folio/bookmark';
import { keyOf, normalize, searchable, storyEntries, storyUrl, titleOf } from '@/lib/folio/story-index';
import { wordCount } from '@/lib/editor/serialization';
import { hasUnsavedForm } from '@/hooks/use-unsaved-changes';
import { useModalHygiene } from '@/hooks/use-modal-hygiene';
import { pageLabel, searchablePages } from '@/components/antiquarian/parchment-sidebar';

/** Anything (the sidebar hint chip, a future button) can open the catalog by
    dispatching this event — avoids threading state through the shell. */
export const OPEN_CATALOG_EVENT = 'zagafy:open-catalog';

const RECENT_ROOMS_KEY = 'zagafy_recent_rooms';

interface CatalogEntry {
  id: string;
  href: string;
  label: string;
  icon: React.ReactNode;
  section: 'recent' | 'actions' | 'pages' | 'chapters' | 'storyIndex';
  /** P10: right-hand meta on the index card (a chapter's word count). */
  meta?: string;
  /** G1: verbs run instead of merely navigating. */
  run?: () => void;
}

/**
 * A1 — the Card Catalog: Ctrl/Cmd+K opens a drawer of index cards over the
 * library. Type to filter rooms (pages) and chapters; arrows walk the cards,
 * Enter pulls the one you're on.
 */
export function CardCatalog() {
  const t = useTranslations('catalog');
  const touch = useTranslations('touch');
  const folio = useTranslations('folio');
  const story = useTranslations('storyIndex');
  const unsaved = useTranslations('unsavedChanges');
  const tNav = useTranslations('nav');
  const router = useRouter();
  const pathname = usePathname();
  const { state } = useStory();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [recentKeys, setRecentKeys] = useState<string[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);

  // Dismissal returns to the opener. A chosen command owns focus instead.
  // Native focus() on Lexical resets its caret, so resume at the bookmark.
  const opener = useRef<HTMLElement | null>(null);
  const close = useCallback(() => {
    const target = opener.current;
    setOpen(false);
    if (!target?.isConnected) return;
    if (target.id === 'draft-text') target.dispatchEvent(new Event('zagafy:resume'));
    else target.focus({ preventScroll: true });
  }, []);

  // G20: Escape clears the query first; a second Escape closes the drawer.
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  });
  const handleEscape = useCallback(() => {
    if (queryRef.current) {
      setQuery('');
      setActive(0);
      return;
    }
    close();
  }, [close]);
  useModalHygiene(panelRef, handleEscape, open, false);
  useLayoutEffect(() => {
    if (open) panelRef.current?.querySelector('input')?.focus();
  }, [open]);

  const openCatalog = useCallback(() => {
    if (document.activeElement instanceof HTMLElement && !panelRef.current?.contains(document.activeElement)) {
      opener.current = document.activeElement;
    }
    setQuery('');
    setActive(0);
    // G3: pull the recent-rooms ledger fresh each time the drawer opens.
    try {
      const raw = localStorage.getItem(RECENT_ROOMS_KEY);
      const recent: unknown = raw ? JSON.parse(raw) : [];
      setRecentKeys(Array.isArray(recent) ? recent.filter(key => typeof key === 'string') : []);
    } catch {
      setRecentKeys([]);
    }
    setOpen(true);
  }, []);

  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (open) close();
        else openCatalog();
      }
    };
    const onOpenEvent = () => openCatalog();
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_CATALOG_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_CATALOG_EVENT, onOpenEvent);
    };
  }, [open, openCatalog, close]);

  const results = useMemo<CatalogEntry[]>(() => {
    if (!open) return [];
    const q = normalize(query);
    const pages = searchablePages
      .filter(n => !q || [pageLabel(n.key, tNav, folio), tNav(n.key), n.href].some(label => normalize(label).includes(q)))
      .map(n => ({
        id: `page-${n.key}`,
        href: n.href,
        label: pageLabel(n.key, tNav, folio),
        icon: <n.icon size={15} aria-hidden="true" className="text-brass-600 shrink-0" />,
        section: 'pages' as const,
      }));
    const chapters = state.chapters
      .map((c, i) => ({
        id: `chapter-${c.id}`,
        href: writeUrl(c.id),
        label: `${i + 1}. ${c.title}`,
        icon: <BookOpen size={15} aria-hidden="true" className="text-sepia-500 shrink-0" />,
        section: 'chapters' as const,
        meta: t('wordsShort', { count: wordCount(c.content) }),
      }))
      .filter(c => !q || normalize(c.label).includes(q));

    // Look up a reference in-place when a manuscript is already open.
    const references = q ? storyEntries(state)
      .filter(entry => searchable(entry).includes(q)).slice(0, 8)
      .map((entry, i) => {
        const key = keyOf(entry);
        const href = storyUrl(entry.kind, key);
        return {
          id: 'reference-' + i, href, section: 'storyIndex' as const, label: titleOf(entry),
          icon: <BookOpen size={15} aria-hidden="true" className="text-sepia-500 shrink-0" />,
          meta: story('singular.' + entry.kind),
          run: () => {
            const request = new CustomEvent('zagafy:open-story', { detail: key, cancelable: true });
            if (window.dispatchEvent(request)) router.push(href);
          },
        };
      }) : [];

    const lastWritten = recentChapters(state.chapters)[0];
    const allActions: CatalogEntry[] = [
      ...(lastWritten
        ? [{
            id: 'action-continue',
            href: writeUrl(lastWritten.id),
            label: t('actionContinue', { title: lastWritten.title }),
            icon: <PenLine size={15} aria-hidden="true" className="text-forest-700 shrink-0" />,
            section: 'actions' as const,
            run: () => {
              router.push(writeUrl(lastWritten.id));
            },
          }]
        : []),
      {
        id: 'action-new-chapter',
        href: '/manuscript?action=new-chapter',
        label: t('actionNewChapter'),
        icon: <Feather size={15} aria-hidden="true" className="text-forest-700 shrink-0" />,
        section: 'actions',
      },
      {
        id: 'action-find-replace',
        href: '/manuscript?action=find-replace',
        label: t('actionFindReplace'),
        icon: <Replace size={15} aria-hidden="true" className="text-forest-700 shrink-0" />,
        section: 'actions',
      },
      {
        id: 'action-sprint',
        href: '/sprints',
        label: t('actionSprint'),
        icon: <Timer size={15} aria-hidden="true" className="text-forest-700 shrink-0" />,
        section: 'actions',
      },
      {
        id: 'action-export',
        href: '/publishing',
        label: t('actionExport'),
        icon: <Download size={15} aria-hidden="true" className="text-forest-700 shrink-0" />,
        section: 'actions',
      },
      {
        // G23: back up the library — settings hosts export/import.
        id: 'action-backup',
        href: '/settings',
        label: t('actionBackup'),
        icon: <Library size={15} aria-hidden="true" className="text-forest-700 shrink-0" />,
        section: 'actions',
      },
    ];
    const actions = allActions.filter(a =>
      !(a.id === 'action-new-chapter' && pathname === '/manuscript' && hasUnsavedForm()) &&
      (!q || normalize(a.label).includes(q)));

    // G3: recently visited rooms lead the drawer when it opens un-queried.
    const recent: CatalogEntry[] = q
      ? []
      : recentKeys
          .map(key => searchablePages.find(n => n.key === key))
          .filter((n): n is (typeof searchablePages)[number] => !!n)
          .slice(0, 4)
          .map(n => ({
            id: `recent-${n.key}`,
            href: n.href,
            label: pageLabel(n.key, tNav, folio),
            icon: <History size={15} aria-hidden="true" className="text-sepia-500 shrink-0" />,
            section: 'recent' as const,
          }));

    return [...recent, ...actions.slice(0, q ? 8 : 5), ...pages.slice(0, q ? 12 : 7), ...chapters.slice(0, 8), ...references];
  }, [query, state, recentKeys, tNav, folio, t, story, router, pathname, open]);

  const clamped = Math.max(0, Math.min(active, results.length - 1));
  const activeId = results[clamped]?.id;
  useEffect(() => {
    if (open && activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [open, activeId, query]);

  const go = (entry: CatalogEntry) => {
    const staysInManager = pathname === '/manuscript' && entry.href.split('?')[0] === pathname;
    if (!staysInManager && hasUnsavedForm() && !window.confirm(unsaved('confirmLeave'))) return;
    setOpen(false);
    if (entry.run) entry.run();
    else router.push(entry.href);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || !results.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(Math.min(clamped + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(Math.max(clamped - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const r = results[clamped];
      if (r) go(r);
    }
  };

  let lastSection: CatalogEntry['section'] | null = null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="workspace-search fixed inset-0 z-[120] flex items-start justify-center px-4 pt-[14vh]"
          role="dialog"
          aria-modal="true"
          aria-label={t('title')}
        >
          <div className="absolute inset-0 bg-sepia-900/60 backdrop-blur-sm" onClick={close} />
          <motion.div
            ref={panelRef}
            initial={{ opacity: 0, scale: 0.97, y: 10, rotateX: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0, rotateX: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={springs.gentle}
            style={{ transformPerspective: 800, transformOrigin: 'top center' }}
            className="relative w-full max-w-lg rounded-xl border border-sepia-300/50 bg-parchment-100 shadow-card-hover texture-parchment overflow-hidden"
          >
            <div className="flex items-center gap-2.5 border-b border-sepia-300/40 px-4 py-3">
              <Search size={16} aria-hidden="true" className="text-brass-600 shrink-0" />
              <input
                aria-label={t('placeholder')}
                role="combobox"
                aria-expanded="true"
                aria-controls="catalog-results"
                aria-activedescendant={activeId}
                value={query}
                onChange={e => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder={t('placeholder')}
                className="w-full bg-transparent text-sm text-sepia-900 placeholder:text-sepia-600 focus:outline-none"
              />
              <button className="touch-only" aria-label={touch('close')} onClick={close}><X size={19}/></button>
              <kbd className="shrink-0 rounded border border-sepia-300/50 bg-parchment-200 px-1.5 py-0.5 font-mono text-[10px] text-sepia-600">esc</kbd>
            </div>

            <div id="catalog-results" role="listbox" aria-label={t('title')} className="max-h-[46vh] overflow-y-auto py-2 custom-scrollbar">
              {results.length === 0 && (
                <p className="px-4 py-6 text-center text-sm italic text-sepia-600">{t('noResults')}</p>
              )}
              {results.map((r, i) => {
                const header = r.section !== lastSection ? r.section : null;
                lastSection = r.section;
                return (
                  <div key={r.id}>
                    {header && (
                      <p className="label-caps px-4 pb-1 pt-2 text-[10px] text-sepia-600">
                        {header === 'storyIndex' ? story('heading') : t(header)}
                      </p>
                    )}
                    <button
                      type="button"
                      id={r.id}
                      role="option"
                      tabIndex={-1}
                      aria-selected={i === clamped}
                      onClick={() => go(r)}
                      onMouseMove={() => setActive(i)}
                      className={`flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm transition-colors ${
                        i === clamped
                          ? 'bg-parchment-200 text-sepia-900 shadow-[inset_2px_0_0_var(--color-brass-600)]'
                          : 'text-sepia-700'
                      }`}
                    >
                      {r.icon}
                      <span className="min-w-0 flex-1 truncate">{r.label}</span>
                      {r.meta && (
                        <span className="shrink-0 font-mono text-[10px] text-sepia-600">{r.meta}</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-sepia-300/40 bg-parchment-200/50 px-4 py-2 font-mono text-[10px] text-sepia-600">
              {/* G22: the sheet of customs is one keystroke away */}
              <span className="mr-auto">? {t('hintShortcuts')}</span>
              <span>↑↓ {t('hintNavigate')}</span>
              <span>↵ {t('hintOpen')}</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Small sidebar chip advertising the catalog; clicking it opens the palette. */
export function CatalogHint() {
  const t = useTranslations('catalog');
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_CATALOG_EVENT))}
      className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-cream-300/60 transition-colors hover:bg-mahogany-800/50 hover:text-cream-100"
    >
      <Library size={13} aria-hidden="true" className="text-brass-400/70" />
      <span className="flex-1 text-left">{t('title')}</span>
      <kbd className="rounded border border-mahogany-700/60 bg-mahogany-800/60 px-1.5 py-0.5 font-mono text-[10px] text-cream-300/70">Ctrl K</kbd>
    </button>
  );
}
