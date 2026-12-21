'use client';

import { workspaceKey } from '@/lib/storage/workspace-storage';
import { registerPendingRecovery } from '@/lib/storage/pending-recovery';
import React, { createContext, useContext, useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { StoreSkeleton } from '@/components/antiquarian/StoreSkeleton';
import { migrateFromLocalStorage } from '@/lib/storage/dexie-db';
import { BookChanged, openBook, sameBook } from '@/lib/protection/ledger';
import { BookWriter } from '@/lib/protection/writer';
import { downloadBook, removeRescue, rescues, RESCUE_CHANGED } from '@/lib/protection/rescue';
import { LoadRecovery } from '@/components/protection/load-recovery';
import { createSnapshot } from '@/lib/snapshot';
import type { WorldBibleSection } from '@/lib/types/world-bible';
import { useSync } from '@/lib/sync/sync-context';
import {
  getActiveProjectId,
  PROJECT_CHANGED,
  PROJECT_CHANGED_EVENT,
} from '@/lib/projects/active-project';

const SYNC_CHANNEL = 'zagafy_sync';

export type CanonStatus = 'confirmed' | 'flexible' | 'draft' | 'discarded';
export type DataSource = 'manuscript' | 'ai-inferred' | 'user-entered';

export interface Chapter {
  /** Project-local Story Index keys, independent of title and chapter order. */
  storyRefs?: string[];
  id: string;
  title: string;
  content: string;
  summary: string;
  canonStatus?: CanonStatus;
  source?: DataSource;
}

export interface Scene {
  id: string;
  chapterId: string;
  title: string;
  content: string;
  summary: string;
  canonStatus?: CanonStatus;
  source?: DataSource;
}

export interface CharacterState {
  emotionalState: string;
  visibleGoal: string;
  hiddenNeed: string;
  currentFear: string;
  dominantBelief: string;
  emotionalWound: string;
  pressureLevel: 'Low' | 'Medium' | 'High' | 'Critical';
  currentKnowledge: string;
  indicator: 'stable' | 'shifting' | 'under pressure' | 'emotionally conflicted' | 'at risk of contradiction';
}

export interface CharacterStateHistory {
  id: string;
  date: string;
  context: string;
  changes: string;
}

export interface CharacterRelationship {
  targetId: string;
  trustLevel: number;
  tensionLevel: number;
  dynamics: string;
}

export interface Character {
  id: string;
  name: string;
  role: string;
  description: string;
  coreIdentity?: string;
  relationships: string;
  dynamicRelationships?: CharacterRelationship[];
  currentState?: CharacterState;
  stateHistory?: CharacterStateHistory[];
  canonStatus?: CanonStatus;
  source?: DataSource;
}

export interface TimelineEvent {
  id: string;
  date: string;
  description: string;
  impact: string;
  canonStatus?: CanonStatus;
  source?: DataSource;
}

export interface OpenLoop {
  id: string;
  description: string;
  status: 'open' | 'closed';
  canonStatus?: CanonStatus;
  source?: DataSource;
}

export interface WorldRule {
  id: string;
  category: string;
  rule: string;
  canonStatus?: CanonStatus;
  source?: DataSource;
}

export interface Conflict {
  id: string;
  title: string;
  description: string;
  status: 'active' | 'resolved';
  canonStatus?: CanonStatus;
  source?: DataSource;
}

export interface Foreshadowing {
  id: string;
  clue: string;
  payoff: string;
  canonStatus?: CanonStatus;
  source?: DataSource;
}

export interface Location {
  id: string;
  name: string;
  description: string;
  importance: string;
  associatedRules: string[];
  canonStatus?: CanonStatus;
  source?: DataSource;
}

export interface Theme {
  id: string;
  theme: string;
  evidence: string[];
  canonStatus?: CanonStatus;
  source?: DataSource;
}

export interface CanonItem {
  id: string;
  category: string;
  description: string;
  status: string;
  sourceReference: string;
}

export interface Ambiguity {
  id: string;
  issue: string;
  affectedSection: string;
  confidence: string;
  recommendedReview: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isBlockedMode?: boolean;
  structured?: Record<string, unknown>;
}

export interface StoryState {
  edition?: import('@/lib/export/edition').Edition;
  assistantBook?: import('@/lib/ai/reading').AssistantBook;
  /** Undirected cross-references between story records. Character dynamics remain directional. */
  story_connections?: [string, string][];
  language: string;
  title: string;
  genre: string[];
  synopsis: string;
  author_intent: string;
  /** MP-04 — manuscript export title-page metadata (Shunn standard format). */
  author_name: string;
  author_email: string;
  author_address: string;
  chapters: Chapter[];
  scenes: Scene[];
  characters: Character[];
  timeline_events: TimelineEvent[];
  open_loops: OpenLoop[];
  world_rules: WorldRule[];
  style_profile: string;
  active_conflicts: Conflict[];
  foreshadowing_elements: Foreshadowing[];
  locations: Location[];
  themes: Theme[];
  canon_items: CanonItem[];
  ambiguities: Ambiguity[];
  chat_messages: ChatMessage[];
  world_bible: WorldBibleSection[];
}

export const defaultState: StoryState = {
  language: 'English',
  title: 'Untitled Project',
  genre: [],
  synopsis: '',
  author_intent: '',
  author_name: '',
  author_email: '',
  author_address: '',
  chapters: [],
  scenes: [],
  characters: [],
  timeline_events: [],
  open_loops: [],
  world_rules: [],
  style_profile: '',
  active_conflicts: [],
  foreshadowing_elements: [],
  locations: [],
  themes: [],
  canon_items: [],
  ambiguities: [],
  chat_messages: [],
  world_bible: [],
};

interface StoryContextType {
  restoreBook: (next: StoryState) => Promise<void>;
  savedAt: number | null;
  revision: number;
  saveStatus: 'saving' | 'saved' | 'failed';
  projectId: string;
  state: StoryState;
  setState: React.Dispatch<React.SetStateAction<StoryState>>;
  updateField: <K extends keyof StoryState>(field: K, value: StoryState[K]) => void;
  /**
   * Persist immediately (bypassing the 500ms debounce) and resolve when the
   * Dexie write completes. Pass the exact state to save; the store also adopts
   * it. Used by flows that navigate right after writing (e.g. Genesis) so the
   * next route sees the saved data instead of racing the debounce.
   */
  saveNow: (next?: StoryState) => Promise<void>;
}

const StoryContext = createContext<StoryContextType | undefined>(undefined);

export function StoryProvider({ children }: { children: React.ReactNode }) {
  const [book, setBook] = useState<BookWriter>();
  const [failed, setFailed] = useState('');
  const generation = useRef(0);

  const load = useCallback(async (project: string, initialize = false) => {
    const request = ++generation.current;
    setBook(undefined);
    setFailed('');
    try {
      if (initialize) await migrateFromLocalStorage();
      const state = await openBook(project, defaultState, initialize);
      if (request !== generation.current) return;
      for (const entry of rescues(project)) {
        if (sameBook(entry.state, state)) removeRescue(entry.key);
      }
      setBook(new BookWriter(project, state, defaultState));
    } catch {
      if (request === generation.current) setFailed(project);
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    void Promise.resolve().then(() => { if (!disposed) return load(getActiveProjectId(), true); });
    return () => { disposed = true; };
  }, [load]);

  if (failed) return <LoadRecovery project={failed} retry={() => void load(failed)}/>;
  if (!book) return <StoreSkeleton/>;
  return <BoundBook key={book.project} writer={book} load={load}>{children}</BoundBook>;
}

function BoundBook({ writer, load, children }: {
  writer: BookWriter;
  load: (id: string) => Promise<void>;
  children: React.ReactNode;
}) {
  const t = useTranslations('protection');
  const projectId = writer.project;
  useEffect(() => registerPendingRecovery({
    projectId, priority: 0,
    capture: () => writer.dirty ? { state: writer.draft, committed: () => { writer.safeguard(); } } : null,
  }), [projectId, writer]);
  const [state, setState] = useState(writer.base);
  const [savedState, setSavedState] = useState(writer.base);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<'failed' | 'conflict' | ''>('');
  const [recoverable, setRecoverable] = useState(() => rescues(projectId).length > 0);
  const channel = useRef<BroadcastChannel | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attempts = useRef(0);
  const firstDirty = useRef<number | null>(null);
  const switching = useRef(false);
  const { notifyWrite } = useSync();

  const cancelTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (retry.current) clearTimeout(retry.current);
    timer.current = retry.current = null;
  }, []);

  const persist = useCallback(async function persist(target: StoryState, restoring = false): Promise<void> {
    cancelTimer();
    firstDirty.current = null;
    try {
      await writer.write(target, restoring);
    } catch (reason) {
      if (writer.dirty) writer.safeguard();
      const conflict = reason instanceof BookChanged;
      if (!restoring || conflict) setError(conflict ? 'conflict' : 'failed');
      if (!conflict && !restoring && attempts.current < 3 && !switching.current && !retry.current) {
        const delay = [2000, 5000, 15000][attempts.current++];
        retry.current = setTimeout(() => {
          if (writer.dirty) void persist(writer.draft).catch(() => {});
        }, delay);
      }
      throw reason;
    }
    attempts.current = 0;
    setSavedState(target);
    setSavedAt(Date.now());
    setError('');
    try {
      notifyWrite();
      channel.current?.postMessage({ type: 'state-updated', projectId, at: Date.now() });
    } catch { /* Sync notification is separate from the durable device save. */ }
  }, [writer, cancelTimer, notifyWrite, projectId]);

  // Keep the latest committed React render available to pagehide, including
  // the debounce interval and time spent awaiting IndexedDB.
  useLayoutEffect(() => {
    if (writer.draft === state) return;
    writer.draft = state;
    cancelTimer();
    firstDirty.current ??= Date.now();
    const remaining = 3000 - (Date.now() - firstDirty.current);
    timer.current = setTimeout(() => {
      void persist(writer.draft).catch(() => {});
    }, Math.max(0, Math.min(500, remaining)));
  }, [state, writer, cancelTimer, persist]);

  const saveNow = useCallback(async (next?: StoryState) => {
    if (switching.current || projectId !== getActiveProjectId()) throw new BookChanged();
    if (next) {
      writer.draft = next;
      setState(next);
    }
    await persist(writer.draft);
  }, [projectId, writer, persist]);

  const restoreBook = useCallback(async (next: StoryState) => {
    if (switching.current || projectId !== getActiveProjectId() || writer.draft !== state) throw new BookChanged();
    if (writer.dirty) await saveNow();
    if (writer.draft !== state || switching.current) throw new BookChanged();
    await persist(next, true);
    if (writer.draft === next) {
      setState(next);
      setRevision(n => n + 1);
    }
  }, [projectId, state, writer, persist, saveNow]);

  const adopt = useCallback((next: StoryState) => {
    cancelTimer();
    writer.adopt(next);
    setSavedState(next);
    setState(next);
    setError('');
    setSavedAt(null);
    setRevision(n => n + 1);
  }, [cancelTimer, writer]);

  useEffect(() => {
    let disposed = false;
    let remoteTimer: ReturnType<typeof setTimeout> | undefined;
    const review = () => setRecoverable(rescues(projectId).length > 0);
    const flush = () => {
      if (!writer.dirty) return true;
      const safe = writer.safeguard();
      void persist(writer.draft).catch(() => {});
      return safe;
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!flush()) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    const visibility = () => { if (document.hidden) flush(); };
    const switchBook = async () => {
      if (switching.current || getActiveProjectId() === projectId) return;
      switching.current = true;
      cancelTimer();
      try {
        while (writer.dirty) await persist(writer.draft);
      } catch {
        if (!writer.safeguard()) {
          switching.current = false;
          return;
        }
      }
      if (disposed) return;
      switching.current = false;
      const id = getActiveProjectId();
      if (id !== projectId) await load(id);
    };
    const receive = (event: MessageEvent) => {
      if (event.data?.type === PROJECT_CHANGED) { void switchBook(); return; }
      if (event.data?.type !== 'state-updated' ||
          (event.data.projectId && event.data.projectId !== projectId)) return;
      clearTimeout(remoteTimer);
      remoteTimer = setTimeout(async () => {
        const base = writer.base;
        try {
          const fresh = await openBook(projectId, defaultState);
          if (disposed || switching.current || writer.base !== base || sameBook(fresh, base)) return;
          if (writer.dirty) return; // optimistic check in commitBook resolves the race
          adopt(fresh);
        } catch { /* Never replace the local draft with an incomplete read. */ }
      }, 250);
    };
    try {
      channel.current = new BroadcastChannel(workspaceKey(SYNC_CHANNEL));
      channel.current.addEventListener('message', receive);
    } catch { /* the transaction still checks for concurrent edits */ }
    window.addEventListener(PROJECT_CHANGED_EVENT, switchBook);
    window.addEventListener(RESCUE_CHANGED, review);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      disposed = true;
      clearTimeout(remoteTimer);
      cancelTimer();
      channel.current?.close();
      window.removeEventListener(PROJECT_CHANGED_EVENT, switchBook);
      window.removeEventListener(RESCUE_CHANGED, review);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('visibilitychange', visibility);
      if (writer.dirty) flush();
    };
  }, [writer, load, projectId, persist, cancelTimer, adopt]);

  const updateField = useCallback(<K extends keyof StoryState>(field: K, value: StoryState[K]) => {
    setState(prev => ({ ...prev, [field]: value }));
  }, []);

  async function resolveConflict() {
    try {
      const draft = writer.draft;
      await createSnapshot(draft, { name: t('localCopy'), storyId: projectId });
      const next = await openBook(projectId, defaultState);
      if (draft === writer.draft && !switching.current) adopt(next);
    } catch { setError('failed'); }
  }

  const saveStatus = error ? 'failed' : state === savedState ? 'saved' : 'saving';
  return (
    <StoryContext.Provider value={{ state, setState, updateField, saveNow, saveStatus, projectId, restoreBook, savedAt, revision }}>
      {error ? <aside className="save-alert" role="alert">
        <strong>{t(error)}</strong>
        {error === 'conflict' ? <button onClick={resolveConflict}>{t('resolve')}</button>
          : <button onClick={() => void saveNow().catch(() => {})}>{t('retry')}</button>}
        <button onClick={() => downloadBook(state)}>{t('download')}</button>
      </aside> : recoverable && <aside className="save-alert recovery-alert" role="status">
        <strong>{t('found')}</strong><Link href="/versions#recovery">{t('review')}</Link>
      </aside>}
      {children}
    </StoryContext.Provider>
  );
}

export function useStory() {
  const context = useContext(StoryContext);
  if (context === undefined) {
    throw new Error('useStory must be used within a StoryProvider');
  }
  return context;
}
