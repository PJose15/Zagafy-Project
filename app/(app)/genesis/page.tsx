'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { motion, AnimatePresence } from 'motion/react';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { useStory } from '@/lib/store';
import { blankChapter, canSetUp } from '@/lib/folio/chapters';
import { writeUrl } from '@/lib/folio/bookmark';
import { convertGenesisToStory } from '@/lib/genesis-converter';
import {
  GENESIS_STEPS,
  GENRE_OPTIONS,
  TONE_OPTIONS,
  createEmptyGenesis,
} from '@/lib/types/genesis';
import type { GenesisStep, GenesisData, AntagonistType } from '@/lib/types/genesis';
import { GenesisSummary } from '@/components/genesis/genesis-summary';
import { useToast } from '@/components/toast';
import { ParchmentCard, BrassButton, ParchmentInput, ParchmentTextarea } from '@/components/antiquarian';
import { fadeUp, springs } from '@/lib/animations';
import { ChevronLeft, ChevronRight, Sparkles, X, UploadCloud } from 'lucide-react';

export default function GenesisPage() {
  const router = useRouter();
  const t = useTranslations('genesis');
  const f = useTranslations('folio');
  const a = useTranslations('arrival');
  const stepLabel = (step: GenesisStep) => t(`steps.${step}.label`);
  const stepDescription = (step: GenesisStep) => t(`steps.${step}.description`);
  // Genre/tone options: the canonical English value stays in state (it is what
  // gets stored); only the chip label is translated. "Science Fiction" →
  // catalog key "scienceFiction".
  const optionKey = (value: string) =>
    value.split(' ').map((w, i) => (i === 0 ? w.toLowerCase() : w)).join('');
  const { state, saveNow } = useStory();
  const { toast } = useToast();
  const [stepIndex, setStepIndex] = useState(0);
  // Leaf-turn direction: forward turns the page rightward, Back leftward.
  const [turnDirection, setTurnDirection] = useState(1);
  const [showSummary, setShowSummary] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [initial] = useState(() => ({
    ...createEmptyGenesis(),
    projectName: state.title === 'Untitled Project' ? '' : state.title,
  }));

  const [data, setData] = useState<GenesisData>(initial);
  const unsaved = useTranslations('unsavedChanges');
  const dirty = data !== initial && !isCreating && canSetUp(state);
  useUnsavedChanges(dirty);

  const currentStep = GENESIS_STEPS[stepIndex];

  const updateField = useCallback(<K extends keyof GenesisData>(field: K, value: GenesisData[K]) => {
    setData(prev => ({ ...prev, [field]: value }));
  }, []);

  // A name is only needed when the author has actually started a character.
  const { protagonist, antagonist } = data;
  const namedProtagonist = Boolean(protagonist.name.trim()) || ![protagonist.description, protagonist.goal, protagonist.fear].some(s => s.trim());
  const namedAntagonist = Boolean(antagonist.name.trim()) || ![antagonist.description, antagonist.motivation].some(s => s.trim());
  const completeNames = namedProtagonist && namedAntagonist;
  const canAdvance = () => Boolean(data.projectName.trim()) &&
    (currentStep !== 'protagonist' || namedProtagonist) && (currentStep !== 'antagonist' || namedAntagonist);

  const handleNext = useCallback(() => {
    setTurnDirection(1);
    if (stepIndex < GENESIS_STEPS.length - 1) {
      setStepIndex(stepIndex + 1);
    } else {
      setShowSummary(true);
    }
  }, [stepIndex]);

  const handleBack = useCallback(() => {
    setTurnDirection(-1);
    if (showSummary) {
      setShowSummary(false);
    } else if (stepIndex > 0) {
      setStepIndex(stepIndex - 1);
    }
  }, [stepIndex, showSummary]);

  const handleEditFromSummary = useCallback((step: GenesisStep) => {
    setTurnDirection(-1);
    setShowSummary(false);
    setStepIndex(GENESIS_STEPS.indexOf(step));
  }, []);

  const handleCreate = useCallback(async () => {
    if (!canSetUp(state) || !data.projectName.trim() || !completeNames || isCreating) return;
    setIsCreating(true);
    const chapter = blankChapter(f('chapter', { number: 1 }));
    const merged = { ...state, ...convertGenesisToStory(data), chapters: [chapter] };
    try {
      await saveNow(merged);
    } catch {
      setIsCreating(false);
      toast(t('saveError'), 'error');
      return;
    }
    router.replace(writeUrl(chapter.id));
  }, [data, state, saveNow, router, toast, t, f, completeNames, isCreating]);

  const toggleGenre = useCallback((genre: string) => {
    setData(prev => {
      const genres = prev.genres ?? [];
      return {
        ...prev,
        genres: genres.includes(genre) ? genres.filter(g => g !== genre) : [...genres, genre],
      };
    });
  }, []);

  const toggleTone = useCallback((tone: string) => {
    setData(prev => {
      const tones = prev.tones ?? [];
      return {
        ...prev,
        tones: tones.includes(tone) ? tones.filter(t => t !== tone) : [...tones, tone],
      };
    });
  }, []);

  const exitGenesis = () => {
    if (!dirty || window.confirm(unsaved('confirmLeave'))) router.replace('/');
  };

  // Import an existing manuscript instead of building from scratch. The import
  // page merges into the active project; this is the escape for writers who
  // already have a novel and shouldn't be forced to start from zero.
  const goImport = () => {
    if (!dirty || window.confirm(unsaved('confirmLeave'))) router.push('/import');
  };

  // World rules management
  const addWorldRule = useCallback(() => {
    setData(prev => ({
      ...prev,
      world: { ...prev.world!, rules: [...(prev.world?.rules ?? []), ''] },
    }));
  }, []);

  const updateWorldRule = useCallback((index: number, value: string) => {
    setData(prev => {
      const rules = [...(prev.world?.rules ?? [])];
      rules[index] = value;
      return { ...prev, world: { ...prev.world!, rules } };
    });
  }, []);

  const removeWorldRule = useCallback((index: number) => {
    setData(prev => {
      const rules = (prev.world?.rules ?? []).filter((_, i) => i !== index);
      return { ...prev, world: { ...prev.world!, rules } };
    });
  }, []);

  if (!canSetUp(state) && !isCreating) {
    return (
      <section className="folio desk-page">
        <h1>{state.title}</h1>
        <p className="my-5">{a('existing')}</p>
        <button className="f-button primary" onClick={exitGenesis}>{f('desk')}</button>
      </section>
    );
  }

  if (showSummary) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8 relative">
        <button
          onClick={exitGenesis}
          className="absolute top-4 right-4 p-2 rounded-full text-sepia-600 hover:text-sepia-900 hover:bg-sepia-300/30 transition-colors"
          aria-label={t('exit')}
        >
          <X size={20} />
        </button>
        <div className="w-full max-w-3xl">
          <button
            onClick={handleBack}
            className="flex items-center gap-1 text-sm text-sepia-600 hover:text-sepia-700 transition-colors mb-6"
          >
            <ChevronLeft size={16} /> {t('backToEditing')}
          </button>
          <GenesisSummary
            data={data}
            onEdit={handleEditFromSummary}
            onCreate={handleCreate}
            isCreating={isCreating}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-8 relative">
      <button
        onClick={exitGenesis}
        className="absolute top-4 right-4 p-2 rounded-full text-sepia-600 hover:text-sepia-900 hover:bg-sepia-300/30 transition-colors"
        aria-label={t('exit')}
      >
        <X size={20} />
      </button>
      <div className="w-full max-w-xl space-y-8">
        {/* Header */}
        <motion.div {...fadeUp} className="text-center space-y-2">
          <div className="flex items-center justify-center gap-2 mb-4">
            <Sparkles size={24} className="text-brass-500" />
            <h1 className="text-2xl font-serif font-bold text-sepia-900">{t('mode')}</h1>
          </div>
          <p className="text-sm text-sepia-600">{t('tagline')}</p>
          <button
            onClick={goImport}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-sepia-800 underline underline-offset-4 hover:text-brass-900 transition-colors mt-1"
          >
            <UploadCloud size={15} aria-hidden="true" /> {t('importInstead')}
          </button>
        </motion.div>

        {/* Step Dots — 24px hit targets (WCAG 2.2 target-size) wrap a small dot.
            M29: the journey line inks itself forward as steps complete, and the
            active dot lands like a drop of ink from the pen. */}
        <div className="relative flex items-center justify-center gap-1 mx-auto w-fit">
          <div
            aria-hidden="true"
            className="absolute left-3 right-3 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-sepia-300/40"
          />
          <motion.div
            aria-hidden="true"
            initial={false}
            animate={{ width: `calc((100% - 1.5rem) * ${stepIndex / Math.max(GENESIS_STEPS.length - 1, 1)})` }}
            transition={springs.gentle}
            className="absolute left-3 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-forest-600/70"
          />
          {GENESIS_STEPS.map((step, i) => (
            <button
              key={step}
              onClick={() => { if (i < stepIndex) { setTurnDirection(-1); setStepIndex(i); } }}
              className={[
                'relative flex items-center justify-center w-6 h-6 rounded-full transition-colors',
                i < stepIndex ? 'cursor-pointer' : 'cursor-default',
              ].join(' ')}
              aria-label={t('stepAria', { num: i + 1, label: stepLabel(step) })}
              aria-current={i === stepIndex ? 'step' : undefined}
            >
              <motion.span
                animate={
                  i === stepIndex
                    ? { scale: [0.5, 1.45, 1.25] }
                    : { scale: 1 }
                }
                transition={i === stepIndex ? { duration: 0.4, times: [0, 0.6, 1], ease: 'easeOut' } : { duration: 0.2 }}
                className={[
                  'w-2.5 h-2.5 rounded-full transition-colors duration-300',
                  i === stepIndex ? 'bg-brass-500' : i < stepIndex ? 'bg-forest-600' : 'bg-sepia-300/50',
                  i < stepIndex ? 'group-hover:bg-forest-500' : '',
                ].join(' ')}
              />
            </button>
          ))}
        </div>

        {/* Step Content */}
        {/* Leaf-turn: the wizard reads like turning pages in a book — Next
            sweeps the leaf rightward, Back leftward. `custom` keeps the
            exiting step's direction in sync when it changes mid-flight. */}
        <AnimatePresence mode="wait" custom={turnDirection}>
          <motion.div
            key={currentStep}
            custom={turnDirection}
            variants={{
              enter: (dir: number) => ({ opacity: 0, x: 20 * dir }),
              center: { opacity: 1, x: 0 },
              exit: (dir: number) => ({ opacity: 0, x: -20 * dir }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={springs.gentle}
          >
            <ParchmentCard padding="lg">
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-serif font-semibold text-sepia-900">
                    {stepLabel(currentStep)}
                  </h2>
                  <p className="text-sm text-sepia-600 mt-1">{stepDescription(currentStep)}</p>
                </div>

                {/* Step-specific form fields */}
                {currentStep === 'name' && (
                  <ParchmentInput
                    value={data.projectName ?? ''}
                    onChange={(e) => updateField('projectName', e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing && canAdvance()) handleNext();
                    }}
                    aria-label={stepLabel('name')}
                    placeholder={t('placeholders.name')}
                    autoFocus
                    data-testid="genesis-name-input"
                  />
                )}

                {currentStep === 'logline' && (
                  <ParchmentTextarea
                    value={data.logline ?? ''}
                    onChange={(e) => updateField('logline', e.target.value)}
                    placeholder={t('placeholders.logline')}
                    rows={3}
                    autoFocus
                    data-testid="genesis-logline-input"
                  />
                )}

                {currentStep === 'genre-tone' && (
                  <div className="space-y-4">
                    <div>
                      <label className="text-xs font-medium text-sepia-700 uppercase tracking-wider">{t('genreLabel')}</label>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {GENRE_OPTIONS.map(g => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => toggleGenre(g)}
                            aria-pressed={data.genres?.includes(g) ?? false}
                            className={[
                              'text-xs px-3 py-1.5 rounded-full border transition',
                              data.genres?.includes(g)
                                ? 'bg-forest-700 text-cream-50 border-forest-600'
                                : 'bg-parchment-200 text-sepia-700 border-sepia-300/50 hover:border-sepia-400',
                            ].join(' ')}
                          >
                            {t(`genreOptions.${optionKey(g)}`)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-sepia-700 uppercase tracking-wider">{t('toneLabel')}</label>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {TONE_OPTIONS.map(tone => (
                          <button
                            key={tone}
                            type="button"
                            onClick={() => toggleTone(tone)}
                            aria-pressed={data.tones?.includes(tone) ?? false}
                            className={[
                              'text-xs px-3 py-1.5 rounded-full border transition',
                              data.tones?.includes(tone)
                                ? 'bg-brass-600 text-cream-50 border-brass-500'
                                : 'bg-parchment-200 text-sepia-700 border-sepia-300/50 hover:border-sepia-400',
                            ].join(' ')}
                          >
                            {t(`toneOptions.${optionKey(tone)}`)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {currentStep === 'protagonist' && (
                  <div className="space-y-3">
                    <ParchmentInput
                      value={data.protagonist?.name ?? ''}
                      onChange={(e) => updateField('protagonist', { ...data.protagonist!, name: e.target.value })}
                      placeholder={t('placeholders.protagName')}
                      autoFocus
                      data-testid="genesis-protag-name"
                    />
                    <ParchmentTextarea
                      value={data.protagonist?.description ?? ''}
                      onChange={(e) => updateField('protagonist', { ...data.protagonist!, description: e.target.value })}
                      placeholder={t('placeholders.protagDesc')}
                      rows={2}
                    />
                    <ParchmentInput
                      value={data.protagonist?.goal ?? ''}
                      onChange={(e) => updateField('protagonist', { ...data.protagonist!, goal: e.target.value })}
                      placeholder={t('placeholders.protagGoal')}
                    />
                    <ParchmentInput
                      value={data.protagonist?.fear ?? ''}
                      onChange={(e) => updateField('protagonist', { ...data.protagonist!, fear: e.target.value })}
                      placeholder={t('placeholders.protagFear')}
                    />
                  </div>
                )}

                {currentStep === 'antagonist' && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-xs font-medium text-sepia-700 uppercase tracking-wider">{t('typeLabel')}</label>
                      <div className="flex gap-2 mt-2">
                        {(['character', 'force', 'internal'] as AntagonistType[]).map(ty => (
                          <button
                            key={ty}
                            type="button"
                            onClick={() => updateField('antagonist', { ...data.antagonist!, type: ty })}
                            aria-pressed={data.antagonist?.type === ty}
                            className={[
                              'text-xs px-3 py-1.5 rounded-full border transition capitalize',
                              data.antagonist?.type === ty
                                ? 'bg-wax-600 text-cream-50 border-wax-500'
                                : 'bg-parchment-200 text-sepia-700 border-sepia-300/50 hover:border-sepia-400',
                            ].join(' ')}
                          >
                            {t(`antagonistType.${ty}`)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <ParchmentInput
                      value={data.antagonist?.name ?? ''}
                      onChange={(e) => updateField('antagonist', { ...data.antagonist!, name: e.target.value })}
                      placeholder={data.antagonist?.type === 'internal' ? t('placeholders.antagNameInternal') : data.antagonist?.type === 'force' ? t('placeholders.antagNameForce') : t('placeholders.antagNameCharacter')}
                      autoFocus
                      data-testid="genesis-antag-name"
                    />
                    <ParchmentTextarea
                      value={data.antagonist?.description ?? ''}
                      onChange={(e) => updateField('antagonist', { ...data.antagonist!, description: e.target.value })}
                      placeholder={t('placeholders.antagDesc')}
                      rows={2}
                    />
                    <ParchmentInput
                      value={data.antagonist?.motivation ?? ''}
                      onChange={(e) => updateField('antagonist', { ...data.antagonist!, motivation: e.target.value })}
                      placeholder={t('placeholders.antagMotivation')}
                    />
                  </div>
                )}

                {currentStep === 'world' && (
                  <div className="space-y-3">
                    <ParchmentTextarea
                      value={data.world?.setting ?? ''}
                      onChange={(e) => updateField('world', { ...data.world!, setting: e.target.value })}
                      placeholder={t('placeholders.worldSetting')}
                      rows={2}
                      autoFocus
                      data-testid="genesis-world-setting"
                    />
                    <ParchmentInput
                      value={data.world?.timePeriod ?? ''}
                      onChange={(e) => updateField('world', { ...data.world!, timePeriod: e.target.value })}
                      placeholder={t('placeholders.worldTime')}
                    />
                    <div>
                      <label className="text-xs font-medium text-sepia-700 uppercase tracking-wider">
                        {t('worldRules')}
                      </label>
                      <div className="space-y-2 mt-2">
                        {(data.world?.rules ?? []).map((rule, i) => (
                          <div key={i} className="flex gap-2">
                            <ParchmentInput
                              value={rule}
                              onChange={(e) => updateWorldRule(i, e.target.value)}
                              placeholder={t('placeholders.worldRule')}
                              className="flex-1"
                            />
                            <button
                              type="button"
                              onClick={() => removeWorldRule(i)}
                              className="text-sepia-600 hover:text-wax-500 transition-colors text-sm px-2"
                              aria-label={t('removeRule')}
                            >
                              x
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={addWorldRule}
                          className="text-xs text-brass-600 hover:text-brass-500 transition-colors"
                        >
                          {t('addRule')}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </ParchmentCard>
          </motion.div>
        </AnimatePresence>

        {stepIndex > 0 && (
          <div className="folio text-center">
            <p className="text-sm mb-3">{a('optional')}</p>
            <button className="f-button primary mx-auto" disabled={isCreating || !canAdvance() || !completeNames} onClick={handleCreate}>
              {a('start')}
            </button>
          </div>
        )}

        {/* Navigation */}
        <div className="flex items-center justify-between">
          <button
            onClick={stepIndex === 0 ? exitGenesis : handleBack}
            disabled={isCreating}
            className="flex items-center gap-1 text-sm text-sepia-600 hover:text-sepia-700 transition-colors"
          >
            <ChevronLeft size={16} />
            {stepIndex === 0 ? t('skip') : t('back')}
          </button>

          <BrassButton
            onClick={handleNext}
            disabled={isCreating || !canAdvance()}
            icon={stepIndex === GENESIS_STEPS.length - 1 ? undefined : <ChevronRight size={16} />}
          >
            {stepIndex === GENESIS_STEPS.length - 1 ? t('review') : t('next')}
          </BrassButton>
        </div>

        {/* Why is Next disabled? Quiet guidance, not an error */}
        <AnimatePresence initial={false}>
          {!canAdvance() && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="text-right text-xs italic text-sepia-600 -mt-4"
              aria-live="polite"
            >
              {t(`requirement.${currentStep}`)}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
