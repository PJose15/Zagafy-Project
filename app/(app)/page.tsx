'use client';

import React, { Suspense } from 'react';
import { useTranslations } from 'next-intl';
import { useStory } from '@/lib/store';
import { useSession } from '@/lib/session';
import { wordCount as countWords } from '@/lib/editor/serialization';
import { motion, useReducedMotion } from 'motion/react';
import { AlertCircle, Flame, BrainCircuit } from 'lucide-react';
import Link from 'next/link';
import { fadeUp, hoverLift } from '@/lib/animations';
import {
  ParchmentCard,
  EmptyState,
  DecorativeDivider,
  FeatureErrorBoundary,
  AnimatedNumber,
  Reveal,
} from '@/components/antiquarian';
import { WritingDesk } from '@/components/folio/desk';
import { usePractice } from '@/hooks/use-practice';
import { useWorkspace } from '@/components/folio/preferences';
import { useGamification } from '@/hooks/use-gamification';
import { useNovelCompletion } from '@/hooks/use-novel-completion';
import dynamic from 'next/dynamic';

const NovelCompletionRitual = dynamic(() => import('@/components/completion/NovelCompletionRitual'), { ssr: false });

const DashboardGamification = React.lazy(() => import('@/components/gamification/dashboard-gamification').then(m => ({ default: m.DashboardGamification })));

const BLOCK_TYPES = ['fear', 'perfectionism', 'direction', 'exhaustion'] as const;

// ─── Inline SVG: Animated Candle ───
// Y10: SMIL <animate> is invisible to the CSS reduced-motion block, so the
// flicker is dropped explicitly and the flame simply holds still.
function CandleIcon() {
  const reduceMotion = useReducedMotion();
  return (
    <svg viewBox="0 0 24 40" className="w-6 h-10 shrink-0" fill="none">
      <rect x="8" y="16" width="8" height="20" rx="1.5" fill="#c49b48" opacity="0.6" />
      <rect x="9" y="14" width="6" height="4" rx="1" fill="#a88540" opacity="0.5" />
      <line x1="12" y1="14" x2="12" y2="10" stroke="#5a3d1e" strokeWidth="0.8" />
      <ellipse cx="12" cy="8" rx="3" ry="5" fill="#c49b48" opacity="0.5">
        {!reduceMotion && (
          <>
            <animate attributeName="ry" values="5;4;5.5;4.5;5" dur="2s" repeatCount="indefinite" />
            <animate attributeName="opacity" values="0.5;0.7;0.4;0.6;0.5" dur="2s" repeatCount="indefinite" />
          </>
        )}
      </ellipse>
      <ellipse cx="12" cy="7" rx="1.5" ry="2.5" fill="#f0dfc0" opacity="0.6">
        {!reduceMotion && (
          <animate attributeName="ry" values="2.5;2;3;2;2.5" dur="1.5s" repeatCount="indefinite" />
        )}
      </ellipse>
    </svg>
  );
}

// ─── Thread SVG for open loops ───
function ThreadWisp() {
  return (
    <svg viewBox="0 0 20 12" className="w-5 h-3 shrink-0 mt-1.5" fill="none">
      <path d="M2 6 Q6 2 10 6 Q14 10 18 6" stroke="#c49b48" strokeWidth="1.2" strokeLinecap="round" opacity="0.5" />
    </svg>
  );
}

// ─── Story Anatomy Bar ───
function StoryAnatomyBar({ chapters, characters, events, conflicts }: {
  chapters: number; characters: number; events: number; conflicts: number;
}) {
  const t = useTranslations('dashboard');
  const total = chapters + characters + events + conflicts;
  if (total === 0) return null;

  const segments = [
    { count: chapters, color: 'bg-forest-700', label: t('anatomy.chapters'), href: '/manuscript' },
    { count: characters, color: 'bg-brass-600', label: t('anatomy.characters'), href: '/characters' },
    { count: events, color: 'bg-sepia-500', label: t('anatomy.timeline'), href: '/timeline' },
    { count: conflicts, color: 'bg-wax-600', label: t('anatomy.conflicts'), href: '/conflicts' },
  ].filter(s => s.count > 0);

  return (
    <motion.div {...fadeUp}>
      <div className="flex items-center gap-3 mb-3">
        <Flame aria-hidden="true" size={16} className="text-brass-600" />
        <h2 className="text-sm font-serif font-semibold text-sepia-600 uppercase tracking-wider">{t('anatomy.heading')}</h2>
        <DecorativeDivider variant="section" className="flex-1" />
      </div>
      <div className="flex h-3 rounded-full overflow-hidden bg-parchment-200/50 border border-sepia-300/20">
        {segments.map((seg) => (
          <Link
            key={seg.label}
            href={seg.href}
            className={`${seg.color} transition-[filter] hover:brightness-110 relative group`}
            style={{ width: `${(seg.count / total) * 100}%` }}
            title={`${seg.label}: ${seg.count}`}
          >
            <span className="sr-only">{seg.label}: {seg.count}</span>
          </Link>
        ))}
      </div>
      <div className="flex gap-4 mt-2">
        {segments.map((seg) => (
          <div key={seg.label} className="flex items-center gap-1.5 text-[10px] text-sepia-600">
            <span className={`w-2 h-2 rounded-full ${seg.color}`} />
            {seg.label}
          </div>
        ))}
      </div>
    </motion.div>
  );
}

// ─── Story Health Card ───
function StoryHealthCard() {
  const t = useTranslations('dashboard');
  // Lazy import analysis modules to avoid bloating the dashboard bundle.
  // Modules are loaded in parallel (not waterfall) and cancelled on unmount.
  const [counts, setCounts] = React.useState<{ unresolved: number; plotHoles: number } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [
          { analyzeStoryState },
          { detectInconsistencies },
          { detectPlotHoles },
          { getResolutions },
          { getStory },
        ] = await Promise.all([
          import('@/lib/story-brain/analyzer'),
          import('@/lib/story-brain/inconsistency-detector'),
          import('@/lib/story-brain/plot-hole-detector'),
          import('@/lib/story-brain/resolutions'),
          import('@/lib/storage/dexie-db'),
        ]);
        if (cancelled) return;
        // Access state from Dexie for dashboard summary (no chapter contents needed)
        const raw = await getStory();
        if (!raw) return;
        if (cancelled) return;
        const state = raw as unknown as import('@/lib/store').StoryState;
        const analysis = analyzeStoryState(state);
        const incs = detectInconsistencies(state, analysis);
        const phs = detectPlotHoles(state, analysis);
        const resolved = new Set(getResolutions().map(r => r.inconsistencyId));
        if (cancelled) return;
        setCounts({
          unresolved: incs.filter(i => !resolved.has(i.id)).length,
          plotHoles: phs.filter(p => !resolved.has(p.id)).length,
        });
      } catch {
        // Silently swallow — dashboard summary is non-critical.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (!counts || (counts.unresolved === 0 && counts.plotHoles === 0)) return null;
  const total = counts.unresolved + counts.plotHoles;

  return (
    <Link href="/story-brain">
      <motion.div {...fadeUp} {...hoverLift}>
        <ParchmentCard padding="lg" hover className="cursor-pointer border-l-4 border-l-wax-500">
          <div className="flex items-center gap-3">
            <BrainCircuit aria-hidden="true" size={20} className="text-wax-500 shrink-0" />
            <div>
              <p className="text-sm font-medium text-sepia-800">
                {t('health.issues', { count: total })}
              </p>
              <p className="text-[10px] text-sepia-600 mt-0.5">
                {counts.unresolved > 0 && t('health.inconsistencies', { count: counts.unresolved })}
                {counts.unresolved > 0 && counts.plotHoles > 0 && ' · '}
                {counts.plotHoles > 0 && t('health.plotHoles', { count: counts.plotHoles })}
              </p>
            </div>
          </div>
        </ParchmentCard>
      </motion.div>
    </Link>
  );
}

// ─── Gamification Skeleton ───
function GamificationSkeleton() {
  return (
    <ParchmentCard padding="lg">
      <div className="animate-pulse space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-parchment-300/40" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-32 bg-parchment-300/40 rounded" />
            <div className="h-2 w-48 bg-parchment-300/30 rounded" />
          </div>
        </div>
        <div className="h-2 w-full bg-parchment-300/30 rounded-full" />
      </div>
    </ParchmentCard>
  );
}

export default function Dashboard() {
  const folio = useTranslations('folio');
  const t = useTranslations('dashboard');
  const { state, projectId } = useStory();
  const { prefs } = usePractice(projectId);
  const { session } = useSession();
  const { achievements } = useWorkspace();
  const { finishing, isLoaded } = useGamification();
  const { novelJustCompleted, completionStats, dismissCompletion } = useNovelCompletion(finishing, isLoaded);

  // Single memoized manuscript total — countWords parses Lexical JSON, so an
  // unmemoized reduce per render (and its duplicate below) got expensive.
  const totalWords = React.useMemo(
    () => state.chapters.reduce((sum, ch) => sum + (ch.content ? countWords(ch.content) : 0), 0),
    [state.chapters]
  );
  const activeConflicts = state.active_conflicts.filter(c => c.status === 'active').length;
  const resolvedConflicts = state.active_conflicts.filter(c => c.status === 'resolved').length;

  const blockType = session.blockType && (BLOCK_TYPES as readonly string[]).includes(session.blockType)
    ? session.blockType
    : null;
  const blockMsg = blockType
    ? { headline: t(`block.${blockType}Headline`), nudge: t(`block.${blockType}Nudge`) }
    : null;

  return (
    <>
      <WritingDesk totalWords={totalWords} />
      <details className="folio more-details">
        <summary>{folio('details')}</summary>
        <div className="space-y-8">
          <h2>{state.title}</h2>
          <p>{state.synopsis}</p>
          {/* Writer's Block Message */}
          {blockMsg && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              data-testid="block-message"
            >
              <ParchmentCard variant="inset" padding="lg" tornEdge className="border-l-4 border-l-brass-500">
                <div className="flex items-start gap-4">
                  <CandleIcon />
                  <div>
                    <p className="text-xl font-serif text-sepia-900">{blockMsg.headline}</p>
                    <p className="text-sm text-sepia-600 mt-2 italic">{blockMsg.nudge}</p>
                  </div>
                </div>
              </ParchmentCard>
            </motion.div>
          )}


          {/* ── Ledger strip: stats demoted to a slim row ── */}
          {!prefs.hideCounts && <motion.div {...fadeUp}>
            <ParchmentCard padding="sm">
              <div className="grid grid-cols-2 md:grid-cols-4 md:divide-x divide-sepia-300/30">
                {[
                  { href: '/manuscript', value: state.chapters.length, label: t('stats.chapters'), extra: totalWords > 0 ? t('stats.words', { count: totalWords.toLocaleString() }) : null },
                  { href: '/characters', value: state.characters.length, label: t('stats.characters'), extra: null },
                  { href: '/timeline', value: state.timeline_events.length, label: t('stats.timelineEvents'), extra: null },
                  { href: '/conflicts', value: state.active_conflicts.length, label: t('stats.conflicts'), extra: activeConflicts + resolvedConflicts > 0 ? t('stats.conflictRatio', { active: activeConflicts, resolved: resolvedConflicts }) : null },
                ].map((s) => (
                  <Link
                    key={s.href}
                    href={s.href}
                    className="group flex flex-col items-center gap-0.5 py-2 px-2 rounded-lg hover:bg-parchment-200/50 transition-colors"
                  >
                    <AnimatedNumber value={s.value} className="text-2xl font-light text-sepia-900" />
                    <span className="label-caps text-[10px] text-sepia-600 group-hover:text-sepia-800 transition-colors">{s.label}</span>
                    {s.extra && <span className="text-[10px] font-mono text-sepia-600/80">{s.extra}</span>}
                  </Link>
                ))}
              </div>
            </ParchmentCard>
          </motion.div>}

          {/* ── Gamification ── */}
          {achievements && <FeatureErrorBoundary title={t('gamificationTitle')}>
            <Suspense fallback={<GamificationSkeleton />}>
              <DashboardGamification />
            </Suspense>
          </FeatureErrorBoundary>}

          {/* ── Story Health ── */}
          <FeatureErrorBoundary title={t('health.boundaryTitle')}>
            <StoryHealthCard />
          </FeatureErrorBoundary>

          {/* ── Story Anatomy ── */}
          <StoryAnatomyBar
            chapters={state.chapters.length}
            characters={state.characters.length}
            events={state.timeline_events.length}
            conflicts={state.active_conflicts.length}
          />

          <Reveal>
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <AlertCircle size={18} className="text-brass-600" />
                <h2 className="text-lg font-serif font-semibold text-parchment-200">{t('openLoops')}</h2>
                <DecorativeDivider variant="section" className="flex-1" />
              </div>
              {state.open_loops.filter(l => l.status === 'open').length === 0 ? (
                <EmptyState
                  variant="loops"
                  title={t('emptyLoopsTitle')}
                  subtitle={t('emptyLoopsSubtitle')}
                />
              ) : (
                <div className="space-y-3">
                  {state.open_loops.filter(l => l.status === 'open').slice(0, 5).map((loop) => (
                    <ParchmentCard key={loop.id} padding="sm" className="flex items-start gap-2">
                      <ThreadWisp />
                      <p className="text-sm text-sepia-700 leading-relaxed">{loop.description}</p>
                    </ParchmentCard>
                  ))}
                </div>
              )}
            </div>
          </Reveal>
        </div>
      </details>
      {achievements && novelJustCompleted && completionStats && (
        <NovelCompletionRitual stats={completionStats} onDismiss={dismissCompletion} />
      )}
    </>
  );
}
