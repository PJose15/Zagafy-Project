'use client';

import { IndexLink } from '@/components/story/story-index';
import { entryKey, removeEntry } from '@/lib/folio/story-index';
import { useStory, TimelineEvent, CanonStatus } from '@/lib/store';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRecordSave } from '@/hooks/use-record-save';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { Plus, Trash2, Edit3, Save, X, Clock } from 'lucide-react';
import { strikeFade, strikeLine } from '@/lib/animations';
import { motion, AnimatePresence } from 'motion/react';
import { useConfirm } from '@/components/confirm-dialog';
import { useToast } from '@/components/toast';
import { BrassButton, CarvedHeader, EmptyState, ParchmentCard, DecorativeDivider, ParchmentInput, ParchmentTextarea, ParchmentSelect, InkStampButton, WaxSealBadge } from '@/components/antiquarian';

const markerColorByCanon: Record<string, string> = {
  confirmed: 'bg-forest-700',
  flexible: 'bg-brass-600',
  draft: 'bg-sepia-500 border border-dashed border-sepia-400',
  discarded: 'bg-wax-600 opacity-50',
};

export default function TimelinePage() {
  const t = useTranslations('timeline');
  const bible = useTranslations('bible');
  const tStatus = useTranslations('canonStatus');
  const tCommon = useTranslations('common');
  const { state, setState } = useStory();
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<TimelineEvent>>({});
  const [isNewItem, setIsNewItem] = useState(false);
  const { saving, commit, saveError, clearError } = useRecordSave();
  useUnsavedChanges(editingId !== null);

  const displayed = isNewItem ? [...state.timeline_events, editForm as TimelineEvent] : state.timeline_events;
  const handleAddEvent = () => {
    const newEvent: TimelineEvent = {
      id: crypto.randomUUID(),
      date: t('newEventDate'),
      description: t('newEventDescription'),
      impact: '',
      canonStatus: 'draft',
    };
    setEditingId(newEvent.id);
    setEditForm(newEvent);
    setIsNewItem(true);
  };

  const handleSave = async () => {
    if (!editingId) return;
    if (!editForm.description?.trim()) return;
    const updated = displayed.map((e) =>
      e.id === editingId ? { ...e, ...editForm } : e
    );
    if (!await commit({ ...state, timeline_events: updated as TimelineEvent[] })) return;
    setEditingId(null);
    setIsNewItem(false);
    toast(t('savedToast'), 'success');
  };

  const handleCancel = () => {
    clearError();
    setEditingId(null);
    setIsNewItem(false);
  };

  const handleDelete = async (id: string) => {
    const event = state.timeline_events.find(e => e.id === id);
    const confirmed = await confirm({
      title: t('deleteTitle'),
      message: t('deleteMessage', { date: event?.date || t('deleteFallback') }),
      confirmLabel: tCommon('delete'),
      variant: 'danger',
    });
    if (!confirmed) return;
    setState(prev => removeEntry(prev, entryKey('event', id)));
    toast(t('deletedToast'), 'success');
  };

  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto space-y-8">
      <IndexLink kind="event" />
      <CarvedHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <BrassButton disabled={!!editingId} onClick={handleAddEvent} icon={<Plus size={18} />}>
            {t('addEvent')}
          </BrassButton>
        }
      />

      <DecorativeDivider variant="chapter-break" className="my-4" />

      <div className="relative space-y-8">
        {/* The timeline thread draws itself down the page on mount */}
        <div aria-hidden="true" className="absolute inset-0 ml-5 -translate-x-px md:mx-auto md:translate-x-0 w-0.5 pointer-events-none">
          <motion.div
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: 0.9, ease: 'easeOut' }}
            className="h-full w-full origin-top bg-gradient-to-b from-transparent via-sepia-300/50 to-transparent"
          />
        </div>
        <AnimatePresence>
          {displayed.map((event, index) => (
            <motion.div
              key={event.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={strikeFade.exit}
              transition={{ delay: Math.min(index, 6) * 0.08 }}
              className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active"
            >
              {/* M16: the event is struck through in ink before it fades */}
              <motion.div
                aria-hidden="true"
                {...strikeLine}
                className="pointer-events-none absolute left-0 right-0 top-1/2 z-20 h-[2px] origin-left rounded-full bg-sepia-700/80"
              />
              <div className={`flex items-center justify-center w-10 h-10 rounded-full border-4 border-parchment-50 ${markerColorByCanon[event.canonStatus || ''] || 'bg-brass-600'} text-sepia-600 group-hover:text-brass-500 group-hover:bg-brass-700 shadow shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 z-10 transition-colors`}>
                <Clock size={16} />
              </div>

              <ParchmentCard className="w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)]">
                <AnimatePresence mode="wait" initial={false}>
                {editingId === event.id ? (
                  <motion.div
                    key="edit" inert={saving} aria-busy={saving}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    className="space-y-4"
                  >
                    <ParchmentInput
                      type="text"
                      value={editForm.date || ''}
                      onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                      className="font-mono text-brass-500"
                      autoFocus placeholder={t('datePlaceholder')}
                    />
                    <ParchmentTextarea
                      value={editForm.description || ''}
                      onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                      className="h-24"
                      placeholder={t('descPlaceholder')}
                    />
                    <ParchmentTextarea
                      value={editForm.impact || ''}
                      onChange={(e) => setEditForm({ ...editForm, impact: e.target.value })}
                      className="h-20"
                      placeholder={t('impactPlaceholder')}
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
                      <InkStampButton variant="ghost" size="sm" onClick={handleCancel} icon={<X size={16} />}>
                        {tCommon('cancel')}
                      </InkStampButton>
                      <InkStampButton variant="primary" size="sm" disabled={!editForm.description?.trim()} onClick={handleSave} icon={<Save size={16} />}>
                        {tCommon('save')}
                      </InkStampButton>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="view"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-2 [overflow-wrap:anywhere]">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm text-brass-500 bg-brass-400/10 px-2 py-1 rounded">{event.date}</span>
                        {event.canonStatus && (
                          <WaxSealBadge status={event.canonStatus} />
                        )}
                      </div>
                      <div className="flex items-center gap-1 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
                        <button
                          onClick={() => {
                            setEditingId(event.id);
                            setEditForm(event);
                          }}
                          className="p-1.5 text-sepia-600 hover:text-brass-500 hover:bg-sepia-300/20 rounded-md transition-colors"
                          disabled={!!editingId}
                          aria-label={t('editAria', { date: event.date })}
                          title={t('editAria', { date: event.date })}
                        >
                          <Edit3 size={16} />
                        </button>
                        <button
                          onClick={() => handleDelete(event.id)}
                          className="p-1.5 text-sepia-600 hover:text-wax-500 hover:bg-sepia-300/20 rounded-md transition-colors"
                          aria-label={t('deleteAria', { date: event.date })}
                          title={t('deleteAria', { date: event.date })}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                    <p className="text-sepia-700 leading-relaxed text-sm mt-3">{event.description}</p>
                    {event.impact && (
                      <div className="mt-4 pt-3 border-t border-sepia-300/50">
                        <span className="text-xs font-medium text-sepia-600 uppercase tracking-wider block mb-1">{t('impactLabel')}</span>
                        <p className="text-sm text-sepia-600">{event.impact}</p>
                      </div>
                    )}
                    <IndexLink kind="event" entry={entryKey('event', event.id)} />
                  </motion.div>
                )}
                </AnimatePresence>
              </ParchmentCard>
            </motion.div>
          ))}
        </AnimatePresence>

        {displayed.length === 0 && (
          <EmptyState variant="timeline" title={t('emptyTitle')} subtitle={t('emptySubtitle')} action={{ label: t('emptyAction'), onClick: handleAddEvent }} />
        )}
      </div>

      <DecorativeDivider variant="chapter-break" className="my-4" />
    </div>
  );
}
