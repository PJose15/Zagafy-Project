/**
 * Phase 5.4 -- sync engine type definitions.
 *
 * These types are shared between client (sync-engine, sync-queue) and server
 * (push/pull API routes). Keep this module free of DOM and Node imports.
 */

/** Entity types that participate in cloud sync. */
export type SyncEntityType =
  | 'story'
  | 'chapter'
  | 'chapterVersion'
  | 'storySnapshot'
  | 'session'
  | 'chatMessage'
  | 'writerInsight'
  | 'comment';

/** A recorded local mutation waiting to be pushed to the server. */
export interface SyncQueueEntry {
  /** Last cloud chapter revision seen before an offline removal. */
  baseVersion?: number;
  /** Auto-generated queue ID (not the entity ID). */
  id: string;
  entityType: SyncEntityType;
  /** The entity's primary key. */
  entityId: string;
  op: 'upsert' | 'delete';
  /** Client-side timestamp when the mutation occurred. */
  timestamp: number;
}

/** A delta sent to the server during push. */
export interface SyncDelta {
  /** A chapter delete must not remove a newer revision. */
  baseVersion?: number;
  entityType: SyncEntityType;
  entityId: string;
  op: 'upsert' | 'delete';
  /** Entity payload resolved at push time. Null for deletes. */
  payload: Record<string, unknown> | null;
  /** Client timestamp of the mutation. */
  timestamp: number;
}

/** Persistent sync metadata stored in Dexie. One row per project. */
export interface SyncMeta {
  /** The active project id -- the row is keyed per project (see dexie v8 migration). */
  id: string;
  /** Server-side story UUID. Created on first sync. */
  serverStoryId: string | null;
  /** ISO timestamp of the last successful pull. */
  lastPulledAt: string | null;
  /** ISO timestamp of the last successful push. */
  lastPushedAt: string | null;
  /** Server optimistic-concurrency version of the story `state` blob. Sent as
   *  the base version on the next story push so a stale overwrite is detected as
   *  a conflict rather than silently clobbering server-side bible edits. */
  serverStoryVersion?: number | null;
  serverDeletedAt?: string | null;
  serverDeletedEntities?: Record<string, string>;
}

/** A conflict detected during push (server version wins). */
export interface ConflictRecord {
  entityType: SyncEntityType;
  entityId: string;
  localPayload: Record<string, unknown> | null;
  serverPayload: Record<string, unknown> | null;
  serverUpdatedAt: string;
  detectedAt: string;
}

/** Sync engine status for UI display. */
export type SyncStatus =
  | 'disabled'
  | 'idle'
  | 'pushing'
  | 'pulling'
  | 'offline'
  | 'error'
  | 'conflict';

/** Shape of the POST /api/sync/push request body. */
export interface PushRequest {
  storyId: string;
  storyTitle: string;
  deltas: SyncDelta[];
}

/** Shape returned by POST /api/sync/push. */
export interface PushResponse {
  /** Required by account-bound clients before removing local queue entries. */
  accountId?: string;
  storyId?: string;
  applied: number;
  conflicts: ConflictRecord[];
  serverTimestamp: string;
  /** Optional: new server version per successfully applied chapter id. When
   *  absent the client falls back to incrementing the version it pushed. */
  chapterVersions?: Record<string, number>;
  chatVersions?: Record<string, number>;
  /** New server version of the story `state` blob after an accepted story
   *  upsert. The client adopts it as the base version for the next push. */
  storyVersion?: number;
}

/** Sync engine events emitted to subscribers. */
export type SyncEvent =
  | { type: 'status-change'; status: SyncStatus }
  | { type: 'push-complete'; applied: number; conflicts: ConflictRecord[] }
  | { type: 'pull-complete'; counts: Record<string, number> }
  | { type: 'error'; message: string };

export interface DeletionReceipt { entityType: Exclude<SyncEntityType, 'story'>; entityId: string; deletedAt: string; }

/** Shape returned by GET /api/sync/pull. */
export interface PullResponse {
  tombstones?: DeletionReceipt[];
  storyDeletedAt?: string;
  accountId?: string;
  storyId: string | null;
  story: Record<string, unknown> | null;
  chapters: Record<string, unknown>[];
  chapterVersions: Record<string, unknown>[];
  storySnapshots: Record<string, unknown>[];
  sessions: Record<string, unknown>[];
  chatMessages: Record<string, unknown>[];
  writerInsights: Record<string, unknown>[];
  comments: Record<string, unknown>[];
  serverTimestamp: string;
}
