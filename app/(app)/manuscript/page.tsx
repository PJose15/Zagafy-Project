'use client';

import { useStory, Chapter, CanonStatus } from '@/lib/store';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRecordSave } from '@/hooks/use-record-save';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { Plus, Trash2, Edit3, Save, X, BookOpen, ChevronUp, ChevronDown, BookCopy, GripVertical, Search } from 'lucide-react';
import { readVersions } from '@/lib/types/chapter-version';
import { motion, AnimatePresence, Reorder, useDragControls, type DragControls } from 'motion/react';
import { useToast } from '@/components/toast';
import { useConfirm } from '@/components/confirm-dialog';
import { AnimatedNumber, BrassButton, CarvedHeader, EmptyState, ParchmentCard, ParchmentInput, ParchmentTextarea, ParchmentSelect, InkStampButton, WaxSealBadge } from '@/components/antiquarian';
import { useReadingTimeLabel } from '@/lib/i18n/useReadingTimeLabel';
import { FindReplaceDialog } from '@/components/manuscript/FindReplaceDialog';
import { ManuscriptEditor } from '@/components/editor/ManuscriptEditor';
import { getPlainText, wordCount, isLexicalJson } from '@/lib/editor/serialization';
import Link from 'next/link';
import { bookmarkedChapter, remember, writeUrl } from '@/lib/folio/bookmark';
import { addVersion } from '@/lib/types/chapter-version';
import { CommentsPanel } from '@/components/comments/CommentsPanel';
import type { CommentSelection, ManuscriptComment } from '@/lib/types/comment';

function VersionCount({ chapterId }: { chapterId: string }) {
  const t = useTranslations('manuscript');
  const [count, setCount] = useState(0);
  useEffect(() => {
    readVersions(chapterId).then(v => setCount(v.length));
  }, [chapterId]);
  if (count === 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5 text-sepia-600">
      <BookCopy size={10} /> {t('versionCount', { count })}
    </span>
  );
}

// A3: a chapter card is dragged by the spine-tab on its left edge; the tab
// owns the drag so text selection and buttons inside the card stay untouched.
function DraggableChapter({
  chapter,
  dragAria,
  children,
}: {
  chapter: Chapter;
  dragAria: string;
  children: React.ReactNode;
}) {
  const controls: DragControls = useDragControls();
  return (
    <Reorder.Item
      value={chapter}
      as="div"
      dragListener={false}
      dragControls={controls}
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      whileDrag={{ scale: 1.015, zIndex: 30, boxShadow: '0 12px 28px rgba(44, 30, 15, 0.28)' }}
      className="relative group/drag"
    >
      <button
        type="button"
        onPointerDown={(e) => controls.start(e)}
        aria-label={dragAria}
        title={dragAria}
        className="absolute -left-3 top-1/2 -translate-y-1/2 z-10 hidden md:flex items-center justify-center w-6 h-10 rounded-md border border-sepia-300/50 bg-parchment-200 text-sepia-500 shadow-parchment cursor-grab active:cursor-grabbing touch-none opacity-0 group-hover/drag:opacity-100 focus-visible:opacity-100 transition-opacity"
      >
        <GripVertical size={14} aria-hidden="true" />
      </button>
      {children}
    </Reorder.Item>
  );
}

export default function ManuscriptPage() {
  const t = useTranslations('manuscript');
  const room = useTranslations('writingRoom');
  const tStatus = useTranslations('canonStatus');
  const tCommon = useTranslations('common');
  const tVersionLabels = useTranslations('versionLabels');
  const readingTime = useReadingTimeLabel();
  const { projectId, state, updateField, saveNow, restoreBook } = useStory();
  const { confirm } = useConfirm();
  const { toast } = useToast();
  // Latest chapters for deferred callbacks (undo restore fires seconds later).
  const chaptersRef = useRef(state.chapters);
  useEffect(() => {
    chaptersRef.current = state.chapters;
  }, [state.chapters]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<Chapter>>({});
  // Unsaved additions belong to the editor, never to the synced book or its backups.
  const [pendingChapter, setPendingChapter] = useState<Chapter | null>(null);
  const displayed = pendingChapter ? [...state.chapters, pendingChapter] : state.chapters;
  const { saving, commit, saveError, clearError } = useRecordSave();
  const bible = useTranslations('bible');
  useUnsavedChanges(editingId !== null);

  // MP-05 — margin comments: latest non-collapsed editor selection (ref so
  // selection churn doesn't re-render) + the selection pinned for composing.
  const selectionRef = useRef<CommentSelection | null>(null);
  const [pendingSelection, setPendingSelection] = useState<CommentSelection | null>(null);
  const handleCommentSelection = useCallback((sel: CommentSelection | null) => {
    if (sel) selectionRef.current = sel;
  }, []);
  const handleCommentShortcut = useCallback(() => {
    if (selectionRef.current) setPendingSelection(selectionRef.current);
  }, []);
  // MP-05 — in-editor highlight ranges: open (unresolved, non-orphaned)
  // comment anchors, decorated by the ManuscriptEditor overlay.
  const [commentRanges, setCommentRanges] = useState<Array<{ start: number; end: number }>>([]);
  const handleCommentsChange = useCallback((comments: ManuscriptComment[]) => {
    setCommentRanges(
      comments
        .filter((c) => !c.resolved && !c.orphaned)
        .map((c) => ({ start: c.startOffset, end: c.endOffset })),
    );
  }, []);
  const editingPlainText = useMemo(
    () => getPlainText(editForm.content || ''),
    [editForm.content],
  );

  const addChapterRef = useRef<() => void>(() => {});
  const handleAddChapter = () => {
    if (editingId) return;
    const newChapter: Chapter = {
      id: crypto.randomUUID(),
      title: t('newChapterTitle', { n: state.chapters.length + 1 }),
      content: '',
      summary: '',
      canonStatus: 'draft',
    };
    setPendingChapter(newChapter);
    setEditingId(newChapter.id);
    setEditForm(newChapter);
    setPendingSelection(null);
    selectionRef.current = null;
  };

  const handleSave = async () => {
    if (!editingId || !editForm.title?.trim() || saving) return;
    const updatedChapters = displayed.map(c =>
      c.id === editingId ? { ...c, ...editForm } : c
    );

    // CB-07: snapshot the pre-migration plain text before the rich-text editor
    // first persists Lexical JSON over it, so the conversion stays reversible.
    const original = state.chapters.find((c) => c.id === editingId);
    const snapshot = async () => {
      if (
        original &&
        original.content.trim() &&
        !isLexicalJson(original.content) &&
        isLexicalJson(editForm.content ?? '')
      ) {
        await addVersion(editingId, original.content, tVersionLabels('beforeRichText'), 'auto-snapshot').catch(() => {
          // Snapshot is best-effort — never block the save.
        });
      }
    };

    if (!await commit({ ...state, chapters: updatedChapters }, snapshot)) return;
    remember(editingId);
    toast(t('savedToast'), 'success');
    setEditingId(null);
    setPendingChapter(null);
    setPendingSelection(null);
    selectionRef.current = null;
  };

  // A9: Ctrl/Cmd+S saves the open chapter instead of invoking the browser
  // save dialog. Latest handlers live in refs so the listeners stay stable.
  const saveRef = useRef<() => void>(() => {});
  useEffect(() => {
    saveRef.current = handleSave;
    addChapterRef.current = handleAddChapter;
  });
  useEffect(() => {
    if (!editingId) return;
    const handle = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [editingId]);

  const handleCancel = () => {
    if (saving) return;
    clearError();
    setEditingId(null);
    setPendingChapter(null);
    setPendingSelection(null);
    selectionRef.current = null;
  };

  const handleDelete = async (id: string) => {
    const index = state.chapters.findIndex(c => c.id === id);
    const chapter = state.chapters[index];
    const confirmed = await confirm({
      title: t('deleteTitle'),
      message: t('deleteMessage', { title: chapter?.title || t('deleteFallback') }),
      confirmLabel: tCommon('delete'),
      variant: 'danger',
    });
    if (!confirmed) return;
    // Finish any pending draft before the transaction that archives the removal.
    try { await saveNow(); } catch { return; }
    updateField('chapters', chaptersRef.current.filter((c) => c.id !== id));
    // A2: a grace period — the toast can slide the chapter back onto its shelf.
    toast(t('deletedToast', { title: chapter?.title || t('deleteFallback') }), 'info', {
      label: tCommon('undo'),
      onClick: () => {
        if (!chapter) return;
        const current = chaptersRef.current;
        if (current.some(c => c.id === chapter.id)) return;
        const restored = [...current];
        restored.splice(Math.min(index, restored.length), 0, chapter);
        updateField('chapters', restored);
      },
    });
  };

  // A7: duplicate a chapter in place — the copy lands right after the original.
  const handleDuplicate = (index: number) => {
    const source = state.chapters[index];
    if (!source) return;
    const copy: Chapter = { ...source, id: crypto.randomUUID(), title: t('copyTitle', { title: source.title }) };
    const arr = [...state.chapters];
    arr.splice(index + 1, 0, copy);
    updateField('chapters', arr);
    toast(t('duplicatedToast', { title: source.title }), 'success');
  };

  const handleMoveUp = (index: number) => {
    if (index <= 0) return;
    const updated = [...state.chapters];
    [updated[index - 1], updated[index]] = [updated[index], updated[index - 1]];
    updateField('chapters', updated);
  };

  const handleMoveDown = (index: number) => {
    if (index >= state.chapters.length - 1) return;
    const updated = [...state.chapters];
    [updated[index], updated[index + 1]] = [updated[index + 1], updated[index]];
    updateField('chapters', updated);
  };

  // Memoize total word count — otherwise reduces over every chapter on every render
  const totalWordCount = useMemo(
    () => state.chapters.reduce((sum, c) => sum + wordCount(c.content), 0),
    [state.chapters]
  );

  // Per-chapter plain text + word count, derived once per chapters change —
  // each collapsed card otherwise re-parses its Lexical JSON (getPlainText +
  // three wordCount calls) on every page render.
  const chapterDerived = useMemo(() => {
    const map = new Map<string, { plain: string; words: number }>();
    for (const c of state.chapters) {
      map.set(c.id, { plain: getPlainText(c.content), words: wordCount(c.content) });
    }
    return map;
  }, [state.chapters]);

  // Phase 4.2 / MP-06 — find-and-replace dialog
  const [findOpen, setFindOpen] = useState(false);

  // G15: compact shelf mode — previews and summaries fold away, persisted.
  const [compact, setCompact] = useState(() => {
    // The book provider mounts this page after it loads the local workspace.
    try { return localStorage.getItem('zagafy_manuscript_compact') === '1'; }
    catch { return false; }
  });
  useEffect(() => {
    try {
      localStorage.setItem('zagafy_manuscript_compact', compact ? '1' : '0');
    } catch { /* best effort */ }
  }, [compact]);

  // A catalog command can also arrive when the chapter manager is already open.
  // Consume it once, without leaving an intent that fires on an unrelated visit.
  const params = useSearchParams();
  useEffect(() => {
    const action = params.get('action');
    if (action !== 'new-chapter' && action !== 'find-replace') return;
    const timer = setTimeout(() => {
      const url = new URL(window.location.href);
      if (url.pathname !== '/manuscript' || url.searchParams.get('action') !== action) return;
      url.searchParams.delete('action');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      if (action === 'find-replace') setFindOpen(true);
      else addChapterRef.current();
    }, 0);
    return () => clearTimeout(timer);
  }, [params]);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f' && !e.shiftKey) {
        // Don't hijack the browser shortcut while the user is editing a
        // textarea — they'd expect the native in-textarea find. We open the
        // global cross-chapter dialog only when no text input has focus.
        const active = document.activeElement;
        const tag = active?.tagName.toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        // The Lexical editor is a contenteditable div, not an input/textarea.
        if (active?.closest('[contenteditable="true"]')) return;
        e.preventDefault();
        setFindOpen(true);
      }
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);

  const handleFindReplaceApply = useCallback(
    (edits: Array<{ chapterId: string; newContent: string }>) => {
      const idToContent = new Map(edits.map(e => [e.chapterId, e.newContent]));
      // Commit the whole batch before reporting new search results. The
      // protected write rejects stale drafts and keeps a pre-change backup.
      return restoreBook({
        ...state,
        chapters: state.chapters.map(c =>
          idToContent.has(c.id) ? { ...c, content: idToContent.get(c.id)! } : c,
        ),
      });
    },
    [state, restoreBook],
  );

  return (
    <div className="p-4 md:p-8 max-w-5xl mx-auto space-y-8">
      <CarvedHeader
        title={t('title')}
        subtitle={
          <>
            {t('subtitleBase')}
            {state.chapters.length > 0 && (
              // Keyed by count so the stat pulses whenever the total changes
              <motion.span
                key={totalWordCount}
                initial={{ scale: 1.06, opacity: 0.6 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
                className="ml-2 text-sepia-600 font-mono inline-block origin-left"
              >
                {t('subtitleStats', { count: totalWordCount, readingTime: readingTime(totalWordCount) })}
              </motion.span>
            )}
          </>
        }
        actions={
          <div className="chapter-actions flex flex-wrap items-center gap-2">
            {/* G15: compact shelf — titles and stats only */}
            <InkStampButton
              variant="ghost"
              size="sm"
              onClick={() => setCompact(c => !c)}
              aria-pressed={compact}
              title={compact ? t('compactOff') : t('compactOn')}
            >
              {compact ? t('compactOff') : t('compactOn')}
            </InkStampButton>
            <BrassButton
              onClick={() => setFindOpen(true)}
              icon={<Search size={16} />}
              aria-label={t('findAria')}
              title={t('findTitle')}
            >
              {t('find')}
            </BrassButton>
            <BrassButton disabled={!!editingId} onClick={handleAddChapter} icon={<Plus size={18} />}>
              {t('newChapter')}
            </BrassButton>
          </div>
        }
      />

      {/* A3: the list is a Reorder group — cards drag by their spine tab */}
      <Reorder.Group
        axis="y"
        as="div"
        values={displayed}
        onReorder={(arr: Chapter[]) => {
          if (!pendingChapter && !saving) updateField('chapters', arr);
        }}
        className="space-y-6"
      >
        <AnimatePresence>
          {displayed.map((chapter, index) => {
            const derived = chapterDerived.get(chapter.id) ?? { plain: '', words: 0 };
            return (
            <DraggableChapter
              key={chapter.id}
              chapter={chapter}
              dragAria={t('dragAria', { title: chapter.title })}
            >
            <ParchmentCard padding="none" className="overflow-hidden page-stack">
              {editingId === chapter.id ? (
                <div className="chapter-form p-4 sm:p-6 space-y-4" inert={saving} aria-busy={saving}>
                  <ParchmentInput
                    type="text"
                    value={editForm.title || ''}
                    onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                    className="text-xl font-serif font-semibold"
                    placeholder={t('titlePlaceholder')}
                    autoFocus
                  />
                  <div className="flex flex-col lg:flex-row gap-4 items-start">
                    <div className="w-full flex-1 min-w-0">
                      <ManuscriptEditor
                        initialContent={editForm.content || ''}
                        onChange={(json) => setEditForm((f) => ({ ...f, content: json }))}
                        placeholder={t('editorPlaceholder')}
                        onCommentSelection={handleCommentSelection}
                        onCommentShortcut={handleCommentShortcut}
                        highlightRanges={commentRanges}
                      />
                    </div>
                    <CommentsPanel
                      chapterId={chapter.id}
                      plainText={editingPlainText}
                      pendingSelection={pendingSelection}
                      onClearSelection={() => setPendingSelection(null)}
                      onCommentsChange={handleCommentsChange}
                    />
                  </div>
                  <ParchmentTextarea
                    value={editForm.summary || ''}
                    onChange={(e) => setEditForm({ ...editForm, summary: e.target.value })}
                    className="h-24"
                    placeholder={t('summaryPlaceholder')}
                  />
                  {saveError && <p className="record-error" role="alert">{saveError}</p>}
                  <div className="record-actions flex flex-wrap items-center gap-3 pt-2">
                    <ParchmentSelect aria-label={bible('canonStatusAria')}
                      value={editForm.canonStatus || 'draft'}
                      onChange={(e) => setEditForm({ ...editForm, canonStatus: e.target.value as CanonStatus })}
                    >
                      <option value="confirmed">{tStatus('confirmed')}</option>
                      <option value="flexible">{tStatus('flexible')}</option>
                      <option value="draft">{tStatus('draft')}</option>
                      <option value="discarded">{tStatus('discarded')}</option>
                    </ParchmentSelect>
                    <div className="flex-1" />
                    <InkStampButton variant="ghost" onClick={handleCancel} icon={<X size={18} />}>
                      {tCommon('cancel')}
                    </InkStampButton>
                    <InkStampButton variant="primary" disabled={!editForm.title?.trim() || saving} onClick={handleSave} icon={<Save size={18} />}>
                      {t('saveChapter')}
                    </InkStampButton>
                  </div>
                </div>
              ) : (
                <div className="p-4 sm:p-6 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-start justify-between mb-4 gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-3">
                      <h2 className="text-2xl font-serif font-semibold text-sepia-900">
                        <Link className="hover:underline underline-offset-4" title={room('write')} href={writeUrl(chapter.id)}>
                          {chapter.title}
                        </Link>
                      </h2>
                      {chapter.canonStatus && (
                        <WaxSealBadge status={chapter.canonStatus} />
                      )}
                    </div>
                    <div className="chapter-tools flex items-center gap-1">
                      <button
                        onClick={() => handleMoveUp(index)}
                        disabled={index === 0}
                        className="p-1.5 text-sepia-600 hover:text-sepia-700 hover:bg-sepia-300/20 rounded-lg transition-colors disabled:opacity-30 disabled:hover:text-sepia-600 disabled:hover:bg-transparent"
                        aria-label={t('moveUpAria', { title: chapter.title })}
                        title={t('moveUpAria', { title: chapter.title })}
                      >
                        <ChevronUp size={16} />
                      </button>
                      <button
                        onClick={() => handleMoveDown(index)}
                        disabled={index === state.chapters.length - 1}
                        className="p-1.5 text-sepia-600 hover:text-sepia-700 hover:bg-sepia-300/20 rounded-lg transition-colors disabled:opacity-30 disabled:hover:text-sepia-600 disabled:hover:bg-transparent"
                        aria-label={t('moveDownAria', { title: chapter.title })}
                        title={t('moveDownAria', { title: chapter.title })}
                      >
                        <ChevronDown size={16} />
                      </button>
                      <button
                        onClick={() => handleDuplicate(index)}
                        className="p-2 text-sepia-600 hover:text-forest-700 hover:bg-sepia-300/20 rounded-lg transition-colors"
                        aria-label={t('duplicateAria', { title: chapter.title })}
                        title={t('duplicateAria', { title: chapter.title })}
                      >
                        <BookCopy size={18} />
                      </button>
                      <button
                        onClick={() => {
                          setEditingId(chapter.id);
                          setEditForm(chapter);
                          setPendingSelection(null);
                          selectionRef.current = null;
                        }}
                        className="p-2 text-sepia-600 hover:text-brass-500 hover:bg-sepia-300/20 rounded-lg transition-colors"
                        disabled={!!editingId}
                        aria-label={t('editAria', { title: chapter.title })}
                        title={t('editAria', { title: chapter.title })}
                      >
                        <Edit3 size={18} />
                      </button>
                      <button
                        onClick={() => handleDelete(chapter.id)}
                        className="p-2 text-sepia-600 hover:text-wax-500 hover:bg-sepia-300/20 rounded-lg transition-colors"
                        aria-label={t('deleteAria', { title: chapter.title })}
                        title={t('deleteAria', { title: chapter.title })}
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </div>
                  {!compact && (
                    <div className="prose prose-sepia max-w-none font-serif text-sepia-700 leading-relaxed line-clamp-4 whitespace-pre-wrap">
                      {derived.plain || <span className="text-sepia-600 italic">{t('emptyChapter')}</span>}
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-3 text-xs text-sepia-600 font-mono">
                    {/* M18: the ledger rolls to its new count when a save lands */}
                    <span>
                      {t.rich('words', {
                        count: derived.words,
                        n: () => <AnimatedNumber value={derived.words} pulseOnChange />,
                      })}
                    </span>
                    <span>{readingTime(derived.words)}</span>
                    <VersionCount chapterId={chapter.id} />
                  </div>
                  {!compact && chapter.summary && (
                    <div className="mt-6 pt-4 border-t border-sepia-300/50">
                      <p className="text-sm font-medium text-sepia-600 uppercase tracking-wider mb-2">{t('summaryLabel')}</p>
                      <p className="text-sm text-sepia-600">{chapter.summary}</p>
                    </div>
                  )}
                </div>
              )}
            </ParchmentCard>
            </DraggableChapter>
            );
          })}
        </AnimatePresence>

        {displayed.length === 0 && (
          <EmptyState variant="manuscript" title={t('emptyTitle')} subtitle={t('emptySubtitle')} action={{ label: t('emptyAction'), onClick: handleAddChapter }} />
        )}
      </Reorder.Group>

      <FindReplaceDialog
        open={findOpen}
        onClose={() => setFindOpen(false)}
        chapters={state.chapters}
        currentChapterId={editingId ?? bookmarkedChapter(state.chapters, projectId)?.id}
        excludedChapterId={editingId}
        onApplyEdits={handleFindReplaceApply}
      />
    </div>
  );
}
