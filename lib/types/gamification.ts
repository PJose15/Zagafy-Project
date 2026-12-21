import { workspaceLocal } from '@/lib/storage/workspace-storage';
// L6: Export for test usage
export const STORAGE_KEY = 'zagafy_gamification';
const STATE_VERSION = 1;

/**
 * Same-tab notification fired after a direct localStorage write to
 * STORAGE_KEY (e.g. the session tracker awarding XP). Storage events only
 * fire cross-tab, so GamificationProvider listens for this to re-read state.
 */
export const GAMIFICATION_UPDATED_EVENT = 'zagafy:gamification-updated';

// ─── XP Types ───

export interface XPEvent {
  id: string;
  type: string;
  amount: number;
  metadata?: string;
  timestamp: string; // ISO 8601
}

export interface XPState {
  totalXP: number;
  level: number;
  events: XPEvent[];
}

// ─── Writing Streak Types ───

export interface StreakDay {
  dateKey: string; // YYYY-MM-DD
  qualified: boolean;
}

export interface WritingStreakState {
  currentStreak: number;
  longestStreak: number;
  lastQualifyingDate: string; // YYYY-MM-DD or ''
  todayQualified: boolean;
  streakHistory: StreakDay[];
}

// ─── Quest Types ───

export type QuestType = 'dialogue' | 'character' | 'story';
export type QuestStatus = 'active' | 'completed' | 'expired';

/**
 * Params a quest template personalizes with. Absent values mean the story had
 * no matching data — the renderer substitutes a translated generic default.
 */
export interface QuestParams {
  name?: string;
  conflict?: string;
  location?: string;
}

export interface DailyQuest {
  id: string;
  type: QuestType;
  /** Legacy English title — kept as fallback for quests stored before i18n. */
  title: string;
  /** Legacy English description — fallback for quests stored before i18n. */
  description: string;
  /**
   * Stable template id (i18n). When present, the renderer translates
   * `gamification.quest.{templateId}.title/description` with `params`
   * instead of showing the persisted English `title`/`description`.
   */
  templateId?: string;
  params?: QuestParams;
  xpReward: number;
  status: QuestStatus;
  dateKey: string; // YYYY-MM-DD
}

export interface QuestsState {
  currentDate: string; // YYYY-MM-DD
  quests: DailyQuest[];
  questHistory: DailyQuest[];
  /**
   * True when today's quests were generated before the story hydrated (empty
   * context → generic placeholder prompts). Lets the provider regenerate them
   * once the real story data arrives. Optional for pre-existing blobs.
   */
  generatedWithoutStory?: boolean;
}

// ─── Sprint Types ───

export type SprintTheme = 'quick-focus' | 'deep-dive' | 'marathon-push' | 'dialogue-sprint' | 'conflict-burst';
export type SprintStatus = 'active' | 'completed' | 'abandoned';

export interface WritingSprint {
  id: string;
  theme: SprintTheme;
  prompt: string;
  durationMinutes: number;
  startTime: string;  // ISO 8601
  endTime: string | null;
  wordsStart: number;
  wordsEnd: number | null;
  wordsWritten: number | null;
  status: SprintStatus;
  targetWords: number;
}

export interface SprintsState {
  activeSprint: WritingSprint | null;
  sprintHistory: WritingSprint[];
}

// ─── Finishing Engine Types ───

export type NarrativePhase = 'setup' | 'rising-action' | 'midpoint' | 'climax' | 'falling-action' | 'resolution';

export interface Milestone {
  id: string;
  phase: NarrativePhase;
  description: string;
  weight: number;
  completed: boolean;
}

export interface FinishingEngineState {
  currentPhase: NarrativePhase;
  overallProgress: number; // 0-100
  milestones: Milestone[];
  /** Legacy English suggestion — fallback for pre-i18n persisted blobs. */
  nextSuggestion: string;
  /**
   * Stable i18n id of the next incomplete milestone (i18n key
   * `gamification.milestoneDesc.{id}`); null when the story is complete
   * (`gamification.milestoneDesc.complete`); absent on pre-i18n blobs
   * (renderer falls back to `nextSuggestion`).
   */
  nextSuggestionId?: string | null;
}

// ─── One-time Award Markers (S5-G1) ───

/**
 * Idempotency markers for the one-shot XP awards (CHAPTER_FINISHED,
 * STREAK_MILESTONE). Optional on the interface so blobs written before this
 * field existed stay valid — readGamification() deep-merges the defaults in,
 * and no version bump is needed (a bump would destructively reset progress).
 */
export interface AwardsState {
  /**
   * Highest streak milestone (7/30/100) already awarded within the CURRENT
   * streak run. Resets when the streak breaks, so a rebuilt streak can earn
   * its milestones again.
   */
  streakMilestoneAwarded: number;
  /**
   * LEGACY global high-water of finished chapters. Superseded by
   * `chapterHighWaterByProject` (chapter awards are per-novel). Kept on the
   * interface so old blobs stay valid through the deep-merge; no longer read.
   */
  chapterHighWater: number;
  /**
   * Per-project high-water of finished chapters (>= CHAPTER_FINISHED_MIN_WORDS)
   * already awarded XP. Keyed by project id because a finished-chapter count is
   * per-novel — a single global mark let one project's count suppress another's
   * CHAPTER_FINISHED awards. On a project's first evaluation the mark is
   * grandfathered to its current finished count so pre-existing chapters don't
   * re-award; only genuinely new finishes earn XP thereafter.
   */
  chapterHighWaterByProject?: Record<string, number>;
  /**
   * Per-project high-water mark of total words that have already earned word-XP.
   * Keyed by project id because gamification is a single global blob — a global
   * mark would suppress legit XP when writing in a second project. Blocks
   * delete-and-rewrite word-XP farming: words only earn XP once they push the
   * project's total past this mark (advanced in whole-100 increments as awarded).
   */
  wordHighWaterByProject?: Record<string, number>;
}

// ─── Root State ───

export interface GamificationState {
  version: number;
  xp: XPState;
  streak: WritingStreakState;
  quests: QuestsState;
  sprints: SprintsState;
  /** The ACTIVE project's finishing state — a view of `finishingByProject`,
   *  kept top-level for consumers that read `gamification.finishing`. */
  finishing: FinishingEngineState;
  awards?: AwardsState;
  /**
   * Per-project finishing-engine state. The finishing engine is per-novel
   * (milestones, overall progress, current phase), but was stored globally —
   * `analyzeStory` latches "once completed, stays completed", so a global seed
   * made a switched-to project inherit the previous novel's completed
   * milestones. Keyed by project id so each novel tracks its own completion.
   */
  finishingByProject?: Record<string, FinishingEngineState>;
}

// ─── Defaults ───

export function defaultXPState(): XPState {
  return { totalXP: 0, level: 1, events: [] };
}

export function defaultStreakState(): WritingStreakState {
  return {
    currentStreak: 0,
    longestStreak: 0,
    lastQualifyingDate: '',
    todayQualified: false,
    streakHistory: [],
  };
}

export function defaultQuestsState(): QuestsState {
  return { currentDate: '', quests: [], questHistory: [] };
}

export function defaultSprintsState(): SprintsState {
  return { activeSprint: null, sprintHistory: [] };
}

export function defaultFinishingState(): FinishingEngineState {
  return {
    currentPhase: 'setup',
    overallProgress: 0,
    milestones: [],
    nextSuggestion: '',
  };
}

export function defaultAwardsState(): AwardsState {
  return {
    streakMilestoneAwarded: 0,
    chapterHighWater: 0,
    chapterHighWaterByProject: {},
    wordHighWaterByProject: {},
  };
}

export function defaultGamificationState(): GamificationState {
  return {
    version: STATE_VERSION,
    xp: defaultXPState(),
    streak: defaultStreakState(),
    quests: defaultQuestsState(),
    sprints: defaultSprintsState(),
    finishing: defaultFinishingState(),
    awards: defaultAwardsState(),
    finishingByProject: {},
  };
}

// ─── Type Guard ───

export function isGamificationState(v: unknown): v is GamificationState {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  if (typeof o.version !== 'number') return false;
  if (typeof o.xp !== 'object' || o.xp === null) return false;
  if (typeof o.streak !== 'object' || o.streak === null) return false;
  if (typeof o.quests !== 'object' || o.quests === null) return false;
  if (typeof o.sprints !== 'object' || o.sprints === null) return false;
  if (typeof o.finishing !== 'object' || o.finishing === null) return false;

  const xp = o.xp as Record<string, unknown>;
  if (typeof xp.totalXP !== 'number' || !Number.isFinite(xp.totalXP)) return false;
  if (typeof xp.level !== 'number' || !Number.isFinite(xp.level)) return false;
  if (!Array.isArray(xp.events)) return false;
  // M10: Shallow-validate first XP event element
  if (xp.events.length > 0) {
    const e = xp.events[0] as Record<string, unknown>;
    if (typeof e?.id !== 'string' || typeof e?.type !== 'string' || typeof e?.amount !== 'number') return false;
  }

  const streak = o.streak as Record<string, unknown>;
  if (typeof streak.currentStreak !== 'number' || !Number.isFinite(streak.currentStreak)) return false;
  if (typeof streak.longestStreak !== 'number' || !Number.isFinite(streak.longestStreak)) return false;
  // L15: Validate todayQualified is boolean
  if (typeof streak.todayQualified !== 'boolean') return false;
  // M10: Shallow-validate first streakHistory element
  if (Array.isArray(streak.streakHistory) && streak.streakHistory.length > 0) {
    const sh = streak.streakHistory[0] as Record<string, unknown>;
    if (typeof sh?.date !== 'string' && typeof sh?.dateKey !== 'string') return false;
    if (typeof sh?.qualified !== 'boolean') return false;
  }

  const quests = o.quests as Record<string, unknown>;
  if (!Array.isArray(quests.quests)) return false;
  // L16: Validate currentDate is string
  if (typeof quests.currentDate !== 'string') return false;
  // M10: Shallow-validate first quest element
  if (quests.quests.length > 0) {
    const q = quests.quests[0] as Record<string, unknown>;
    if (typeof q?.id !== 'string' || typeof q?.title !== 'string' || typeof q?.status !== 'string') return false;
  }

  const sprints = o.sprints as Record<string, unknown>;
  if (!Array.isArray(sprints.sprintHistory)) return false;

  const finishing = o.finishing as Record<string, unknown>;
  if (typeof finishing.overallProgress !== 'number' || !Number.isFinite(finishing.overallProgress)) return false;
  // M19: Validate currentPhase is a known value
  const validPhases = ['setup', 'rising-action', 'midpoint', 'climax', 'falling-action', 'resolution'];
  if (typeof finishing.currentPhase !== 'string' || !validPhases.includes(finishing.currentPhase)) return false;
  // M19: Validate milestones is an array
  if (!Array.isArray(finishing.milestones)) return false;

  return true;
}

// ─── LocalStorage CRUD ───

/**
 * Salvage a stored (structurally-valid) gamification blob onto the current
 * defaults. Used for BOTH the current version and any past/unknown version:
 * previously a `version !== STATE_VERSION` mismatch hard-RESET to defaults,
 * silently destroying every user's XP/streak/level the moment STATE_VERSION was
 * ever bumped. Deep-merging instead preserves progress across version changes;
 * unrecognized-but-valid sub-fields are kept, missing ones are defaulted, and
 * the version is stamped forward. Genuinely un-salvageable input (corrupt JSON
 * or failing isGamificationState) still falls back to defaults upstream.
 */
export function migrateGamification(parsed: GamificationState): GamificationState {
  return {
    ...defaultGamificationState(),
    ...parsed,
    version: STATE_VERSION,
    xp: { ...defaultXPState(), ...(parsed.xp || {}) },
    streak: { ...defaultStreakState(), ...(parsed.streak || {}) },
    quests: { ...defaultQuestsState(), ...(parsed.quests || {}) },
    sprints: { ...defaultSprintsState(), ...(parsed.sprints || {}) },
    finishing: { ...defaultFinishingState(), ...(parsed.finishing || {}) },
    awards: { ...defaultAwardsState(), ...(parsed.awards || {}) },
    finishingByProject: { ...(parsed.finishingByProject || {}) },
  };
}

export function readGamification(): GamificationState {
  try {
    const raw = workspaceLocal.getItem(STORAGE_KEY);
    if (!raw) return defaultGamificationState();
    const parsed = JSON.parse(raw);
    if (!isGamificationState(parsed)) return defaultGamificationState();
    // Migrate (never wipe) across version changes — see migrateGamification.
    return migrateGamification(parsed);
  } catch {
    return defaultGamificationState();
  }
}

export function writeGamification(state: GamificationState): boolean {
  try {
    workspaceLocal.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
