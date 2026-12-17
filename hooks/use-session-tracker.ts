'use client';

import { useRef, useEffect, useCallback, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useStory } from '@/lib/store';
import {
  addSession,
  getProjectId,
  saveWipSession,
  readWipSession,
  clearWipSession,
} from '@/lib/types/writing-session';
import type { WritingSession, FlowScore } from '@/lib/types/writing-session';
import { getActiveHeteronymId, readHeteronyms } from '@/lib/types/heteronym';
import type { MetricsCollector } from '@/lib/flow-metrics';
import { readGamification, writeGamification, GAMIFICATION_UPDATED_EVENT } from '@/lib/types/gamification';
import { awardXP, XP_RATES } from '@/lib/gamification/xp';
import { EDIT, FINISH, RECORDED, setLive } from '@/lib/folio/practice';
import { formatDateKey } from '@/lib/gamification/date-utils';
import { wordCount } from '@/lib/editor/serialization';

const MIN_WORDS_TO_START = 10;
const IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
const HEARTBEAT_INTERVAL_MS = 30 * 1000; // 30 seconds
const MIN_SESSION_WORDS = 5; // minimum words added to count as a session
const MIN_FLOW_SCORE_MINUTES = 3; // minimum session length to show flow score modal

interface SessionTrackerOptions {
  metricsCollectorRef?: React.RefObject<MetricsCollector | null>;
}

interface SessionTrackerState {
  pendingFlowScore: { sessionId: string } | null;
  dismissFlowScore: () => void;
}

export function useSessionTracker(options?: SessionTrackerOptions): SessionTrackerState {
  const metricsRef = options?.metricsCollectorRef;
  const { state, projectId = getProjectId() } = useStory();
  const pathname = usePathname();

  const [pendingFlowScore, setPendingFlowScore] = useState<{ sessionId: string } | null>(null);

  // Compute total word count across all chapters (CB-07: chapter.content is
  // Lexical JSON — wordCount() decodes it instead of splitting raw JSON)
  const totalWordCount = useMemo(() => {
    return state.chapters.reduce((sum, ch) => sum + wordCount(ch.content), 0);
  }, [state.chapters]);

  // Refs for session tracking
  const isActiveRef = useRef(false);
  const sessionStartRef = useRef<string | null>(null);
  const wordsAtStartRef = useRef(0);
  const sessionIdRef = useRef<string | null>(null);
  const projectNameRef = useRef('');
  const heteronymIdRef = useRef<string | null>(null);
  const heteronymNameRef = useRef<string | null>(null);
  const baselineWordCountRef = useRef<number | null>(null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastWordCountRef = useRef(totalWordCount);
  const pathnameRef = useRef(pathname);
  const owner = useRef(projectId);
  const editedAt = useRef<number | null>(null);

  // endSession reads stable refs and module-level helpers, so manual memoization
  // is intentional — it must keep a stable identity to feed useEffect deps below
  // without re-firing them on every render. The React Compiler heuristic can't
  // infer that, so we suppress its hint for this one callback.
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const endSession = useCallback((idle = false) => {
    if (!isActiveRef.current || !sessionIdRef.current || !sessionStartRef.current) return;

    const wordsEnd = lastWordCountRef.current;
    const wordsAdded = Math.max(0, wordsEnd - wordsAtStartRef.current);
    const edited = editedAt.current;
    editedAt.current = null;
    if (edited !== null) setLive(null);

    isActiveRef.current = false;

    // Clear timers
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (heartbeatTimerRef.current) {
      clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }

    clearWipSession(edited !== null);

    // In the manuscript and Flow we know an edit happened, even if it
    // shortened a sentence. Legacy bulk chapter updates keep their threshold.
    if (edited === null && wordsAdded < MIN_SESSION_WORDS) {
      sessionIdRef.current = null;
      sessionStartRef.current = null;
      return;
    }

    const endedAt = new Date(idle && edited !== null ? edited : Date.now()).toISOString();
    const durationMs = new Date(endedAt).getTime() - new Date(sessionStartRef.current).getTime();
    const durationMinutes = durationMs / 60_000;

    // Capture keystroke metrics if collector is available
    const collector = metricsRef?.current ?? null;
    const keystrokeMetrics = collector ? collector.getSnapshot() : null;
    const autoFlowScore = collector ? collector.computeAutoFlowScore() : null;
    const flowMoments = collector ? collector.detectFlowMoments() : null;

    const session: WritingSession = {
      id: sessionIdRef.current,
      projectId: owner.current,
      projectName: projectNameRef.current,
      startedAt: sessionStartRef.current,
      endedAt,
      wordsStart: wordsAtStartRef.current,
      wordsEnd,
      wordsAdded,
      flowScore: null,
      heteronymId: heteronymIdRef.current,
      heteronymName: heteronymNameRef.current,
      keystrokeMetrics,
      autoFlowScore,
      flowMoments: flowMoments && flowMoments.length > 0 ? flowMoments : null,
    };

    // Award gamification XP for words and session completion
    try {
      let gam = readGamification();
      // XP for words: +10 per 100 words, but only for words that push this
      // project's total past its high-water mark. Awarding on raw session
      // `wordsAdded` let a writer farm XP by deleting then re-typing the same
      // words (the baseline resets on navigation); gating on a persistent
      // per-project high-water blocks that while still rewarding real new words.
      const projectId = owner.current;
      const awards = gam.awards ?? { streakMilestoneAwarded: 0, chapterHighWater: 0, wordHighWaterByProject: {} };
      const hwByProject = awards.wordHighWaterByProject ?? {};
      // An existing draft should not grant XP on its first tiny revision.
      const highWater = hwByProject[projectId] ?? (edited === null ? 0 : wordsAtStartRef.current);
      if (edited !== null && hwByProject[projectId] === undefined) {
        gam = { ...gam, awards: { ...awards, wordHighWaterByProject: { ...hwByProject, [projectId]: highWater } } };
      }
      const newWords = Math.max(0, wordsEnd - highWater);
      const awardedWords = Math.floor(newWords / 100) * 100;
      if (awardedWords > 0) {
        const wordXP = (awardedWords / 100) * XP_RATES.WORDS_100;
        gam = {
          ...gam,
          xp: awardXP(gam.xp, 'words', wordXP, `${awardedWords} words written`),
          awards: {
            ...awards,
            wordHighWaterByProject: { ...hwByProject, [projectId]: highWater + awardedWords },
          },
        };
      }
      // XP for session completion (≥10 min)
      if (durationMinutes >= 10) {
        gam = { ...gam, xp: awardXP(gam.xp, 'session', XP_RATES.SESSION_COMPLETE, `${Math.round(durationMinutes)}min session`) };
      }
      writeGamification(gam);
    } catch {
      // Best effort — gamification XP should not block session tracking
    }

    // Notify the same-tab GamificationProvider (storage events are cross-tab
    // only). Dispatched after the session commit settles so the provider's
    // re-evaluation sees both the new session and the XP written above.
    addSession(session)
      .then(() => window.dispatchEvent(new Event(RECORDED)))
      .catch(() => { /* best effort */ })
      .finally(() => {
        window.dispatchEvent(new Event(GAMIFICATION_UPDATED_EVENT));
      });

    // Only show flow score modal for sessions longer than 3 minutes
    if (durationMinutes > MIN_FLOW_SCORE_MINUTES) {
      setPendingFlowScore({ sessionId: session.id });
    }

    sessionIdRef.current = null;
    sessionStartRef.current = null;
  }, [metricsRef]);

  const startSession = useCallback((wordsAtStart: number) => {
    if (isActiveRef.current) return;

    isActiveRef.current = true;
    owner.current = projectId;
    sessionIdRef.current = crypto.randomUUID();
    sessionStartRef.current = new Date().toISOString();
    wordsAtStartRef.current = wordsAtStart;
    projectNameRef.current = state.title || 'Untitled Project';

    // Capture active heteronym
    const activeId = getActiveHeteronymId();
    const heteronyms = readHeteronyms();
    const active = activeId ? heteronyms.find(h => h.id === activeId) : null;
    heteronymIdRef.current = active?.id ?? null;
    heteronymNameRef.current = active?.name ?? null;

    // Start heartbeat
    heartbeatTimerRef.current = setInterval(() => {
      if (sessionIdRef.current && sessionStartRef.current) {
        saveWipSession({
          id: sessionIdRef.current,
          projectId: owner.current,
          ...(editedAt.current !== null ? { lastEdit: new Date(editedAt.current).toISOString() } : {}),
          projectName: projectNameRef.current,
          startedAt: sessionStartRef.current,
          wordsStart: wordsAtStartRef.current,
          currentWords: lastWordCountRef.current,
          heteronymId: heteronymIdRef.current,
          heteronymName: heteronymNameRef.current,
        });
      }
    }, HEARTBEAT_INTERVAL_MS);
  }, [state.title, projectId]);

  const resetIdleTimer = useCallback(() => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => {
      endSession(true);
    }, IDLE_TIMEOUT_MS);
  }, [endSession]);

  // Changes from real editors arrive before a render or the Flow save
  // debounce. Imports and changes to project metadata never fire this event.
  useEffect(() => {
    function onEdit(event: Event) {
      const detail = (event as CustomEvent<{ projectId: string; delta: number }>).detail;
      if (detail.projectId !== projectId || !Number.isSafeInteger(detail.delta)) return;
      const now = Date.now();
      if (editedAt.current !== null && (now - editedAt.current >= IDLE_TIMEOUT_MS ||
          formatDateKey(new Date(editedAt.current)) !== formatDateKey(new Date(now)))) endSession(true);
      if (!isActiveRef.current) startSession(lastWordCountRef.current);
      editedAt.current = now;
      lastWordCountRef.current = Math.max(0, lastWordCountRef.current + detail.delta);
      setLive({ id: sessionIdRef.current!, project: projectId, start: Date.parse(sessionStartRef.current!),
        words: Math.max(0, lastWordCountRef.current - wordsAtStartRef.current) });
      resetIdleTimer();
    }
    const finish = () => endSession();
    function visibility() {
      if (document.hidden && editedAt.current !== null) endSession(true);
    }
    window.addEventListener(EDIT, onEdit);
    window.addEventListener(FINISH, finish);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener(EDIT, onEdit);
      window.removeEventListener(FINISH, finish);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [projectId, startSession, resetIdleTimer, endSession]);

  // Close the original book before a new project's total can replace its count.
  useEffect(() => {
    if (pathname !== pathnameRef.current || owner.current !== projectId) {
      endSession();
      pathnameRef.current = pathname;
      owner.current = projectId;
      lastWordCountRef.current = totalWordCount;
      baselineWordCountRef.current = null;
    }
  }, [pathname, projectId, totalWordCount, endSession]);

  // Only the older chapter manager commits a batch without an edit signal.
  useEffect(() => {
    if (editedAt.current !== null) return;
    const delta = totalWordCount - lastWordCountRef.current;
    lastWordCountRef.current = totalWordCount;

    if (pathname === '/manuscript' && delta > 0) {
      if (!isActiveRef.current) {
        // Initialize baseline on first observation
        if (baselineWordCountRef.current === null) {
          baselineWordCountRef.current = totalWordCount;
          return;
        }

        const sinceBaseline = totalWordCount - baselineWordCountRef.current;
        if (sinceBaseline >= MIN_WORDS_TO_START) {
          startSession(baselineWordCountRef.current);
          resetIdleTimer();
        }
      } else {
        // Already active — reset idle timer on new words
        resetIdleTimer();
      }
    }
  }, [totalWordCount, pathname, startSession, resetIdleTimer]);

  // WIP recovery on mount
  useEffect(() => {
    const wip = readWipSession();
    if (wip) {
      const wordsAdded = Math.max(0, wip.currentWords - wip.wordsStart);
      const lastEdit = wip.lastEdit && Number.isFinite(Date.parse(wip.lastEdit)) ? wip.lastEdit : null;
      if (lastEdit || wordsAdded >= MIN_SESSION_WORDS) {
        const recovered: WritingSession = {
          id: wip.id,
          projectId: wip.projectId,
          projectName: wip.projectName,
          startedAt: wip.startedAt,
          endedAt: lastEdit ?? wip.startedAt,
          wordsStart: wip.wordsStart,
          wordsEnd: wip.currentWords,
          wordsAdded,
          flowScore: null,
          heteronymId: wip.heteronymId ?? null,
          heteronymName: wip.heteronymName ?? null,
          keystrokeMetrics: null,
          autoFlowScore: null,
          flowMoments: null,
        };
        addSession(recovered).then(() => window.dispatchEvent(new Event(RECORDED))).catch(() => { /* best effort */ });
      }
      clearWipSession(!!lastEdit);
    }
  }, []);

  // beforeunload — save WIP
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (isActiveRef.current && sessionIdRef.current && sessionStartRef.current) {
        saveWipSession({
          id: sessionIdRef.current,
          projectId: owner.current,
          ...(editedAt.current !== null ? { lastEdit: new Date(editedAt.current).toISOString() } : {}),
          projectName: projectNameRef.current,
          startedAt: sessionStartRef.current,
          wordsStart: wordsAtStartRef.current,
          currentWords: lastWordCountRef.current,
          heteronymId: heteronymIdRef.current,
          heteronymName: heteronymNameRef.current,
        });
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      // Cleanup timers on unmount
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      if (heartbeatTimerRef.current) clearInterval(heartbeatTimerRef.current);
    };
  }, []);

  const dismissFlowScore = useCallback(() => {
    setPendingFlowScore(null);
  }, []);

  return { pendingFlowScore, dismissFlowScore };
}
