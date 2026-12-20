import { db, putStory, type DexieChapter, type DexieSyncQueueEntry } from '@/lib/storage/dexie-db';
import { createSnapshot } from '@/lib/snapshot';
import { wordCount } from '@/lib/editor/serialization';
import type { StoryState } from '@/lib/store';

export class BookChanged extends Error {}
export class IncompleteBook extends Error {}
const INTERVAL = 10 * 60_000;

export function validateBook(book: StoryState) {
  if (!book || typeof book.title !== 'string' || !Array.isArray(book.chapters)) throw new IncompleteBook();
  const seen = new Set<string>();
  for (const chapter of book.chapters) {
    if (!chapter || typeof chapter.id !== 'string' || !chapter.id || seen.has(chapter.id) ||
        typeof chapter.content !== 'string' || typeof chapter.title !== 'string') throw new IncompleteBook();
    seen.add(chapter.id);
  }
}

// The story row deliberately stores blank content. A failed chapter read
// must never masquerade as a successful load of an empty manuscript.
async function readInside(project: string, defaults: StoryState) {
  const row = await db.stories.get(project);
  if (!row) throw new BookChanged();
  const data = JSON.parse(row.data);
  if (!data || !Array.isArray(data.chapters)) throw new IncompleteBook();
  const state: StoryState = { ...defaults, ...data };
  const rows = await db.chapters.where('projectId').equals(project).toArray();
  const byId = new Map(rows.map(ch => [ch.id, ch]));
  state.chapters = state.chapters.map(ch => {
    const saved = byId.get(ch.id);
    if (!saved && !ch.content) throw new IncompleteBook();
    return { ...ch, content: saved ? saved.content : ch.content };
  });
  validateBook(state);
  return { state, row, byId };
}

export async function openBook(project: string, defaults: StoryState, initialize = false) {
  return db.transaction(initialize ? 'rw' : 'r', db.stories, db.chapters, async () => {
    if (initialize && !await db.stories.get(project)) {
      if (await db.chapters.where('projectId').equals(project).count()) throw new IncompleteBook();
      await putStory({ ...defaults }, { projectId: project });
    }
    return (await readInside(project, defaults)).state;
  });
}

export function sameBook(left: StoryState, right: StoryState) {
  return left === right || JSON.stringify(left) === JSON.stringify(right);
}

export async function commitBook(project: string, defaults: StoryState, base: StoryState, next: StoryState, restoring = false) {
  validateBook(next);
  await db.transaction('rw', [db.stories, db.chapters, db.storySnapshots, db.syncQueue, db.syncMeta], async () => {
    const deleted = (await db.syncMeta.get(project))?.serverDeletedEntities;
    if (deleted && next.chapters.some(ch => deleted['chapter:' + ch.id])) {
      throw new BookChanged('Chapter was deleted in the cloud. Restore as a separate copy.');
    }
    const { state: current, row, byId } = await readInside(project, defaults);
    if (!sameBook(current, base)) {
      if (sameBook(current, next)) return;
      throw new BookChanged('A newer copy of this book exists');
    }
    if (!restoring && sameBook(current, next)) return;
    const now = Date.now();
    const ids = new Map(next.chapters.map(ch => [ch.id, ch]));
    const removed = current.chapters.filter(ch => !ids.has(ch.id));
    const erasing = removed.length > 0 || current.chapters.some(ch => {
      const replacement = ids.get(ch.id);
      if (!replacement || replacement.content === ch.content) return false;
      const before = wordCount(ch.content);
      const after = wordCount(replacement.content);
      return before > 0 && (!after || (before - after >= 100 && after < before / 2));
    });
    const words = next.chapters.reduce((sum, ch) => sum + wordCount(ch.content), 0);
    const due = !row.lastBackupAt || now < row.lastBackupAt || now - row.lastBackupAt >= INTERVAL;
    const kind = restoring ? 'beforeRestore' : erasing ? 'beforeRemoval' : due && words ? 'automatic' : null;
    if (kind) {
      // createSnapshot joins this Dexie transaction. A failed safety copy
      // therefore cannot be followed by a destructive write.
      await createSnapshot(kind === 'automatic' ? next : current, { storyId: project, name: kind, kind });
    }

    const changes: DexieSyncQueueEntry[] = [];
    function queue(entityType: 'story' | 'chapter', entityId: string, op: 'upsert' | 'delete') {
      const baseVersion = op === 'delete' ? byId.get(entityId)?.version ?? 0 : undefined;
      changes.push({ id: crypto.randomUUID(), projectId: project, entityType, entityId, op, timestamp: now, baseVersion });
    }

    const writes: DexieChapter[] = [];
    for (const ch of next.chapters) {
      const old = byId.get(ch.id);
      if (old && old.title === ch.title && old.summary === ch.summary && old.content === ch.content &&
          old.canonStatus === ch.canonStatus && old.source === ch.source) continue;
      const { id, title, content, summary, canonStatus, source } = ch;
      writes.push({ id, projectId: project, title, content, summary, canonStatus, source,
        updatedAt: now, version: old?.version });
      queue('chapter', id, 'upsert');
    }

    // Chapter ids are global primary keys. Never steal another book's text
    // when an imported backup reuses one of its chapter ids.
    const incoming = writes.filter(ch => !byId.has(ch.id)).map(ch => ch.id);
    if (incoming.length && (await db.chapters.bulkGet(incoming)).some(ch => ch && ch.projectId !== project)) {
      throw new IncompleteBook('Chapter id belongs to a different book');
    }
    const stripped = { ...next, chapters: next.chapters.map(ch => ({ ...ch, content: '' })) };
    await putStory(stripped, { projectId: project, wordCount: words });
    if (kind) await db.stories.update(project, { lastBackupAt: now });
    if (writes.length) await db.chapters.bulkPut(writes);
    if (removed.length) {
      await db.chapters.bulkDelete(removed.map(ch => ch.id));
      for (const ch of removed) queue('chapter', ch.id, 'delete');
    }
    queue('story', project, 'upsert');
    await db.syncQueue.bulkPut(changes);
  });
}

// A downloaded copy can refer to chapters that still belong to another book.
// Only move ids that collide, preserving the scene-to-chapter links.
export async function prepareImport(book: StoryState, project: string) {
  validateBook(book);
  // Local forensic records belong in the downloaded recovery file only.
  // Do not include removed history or private conversations in a story push.
  book = { ...book };
  Reflect.deleteProperty(book, 'deletionRecoveryRecords');
  Reflect.deleteProperty(book, 'chatRecoveryRecords');
  const rows = await db.chapters.bulkGet(book.chapters.map(ch => ch.id));
  const replacements = new Map<string, string>();
  const deleted = (await db.syncMeta.get(project))?.serverDeletedEntities;
  for (const chapter of book.chapters) {
    if (deleted?.['chapter:' + chapter.id]) replacements.set(chapter.id, crypto.randomUUID());
  }
  for (const row of rows) {
    if (row && row.projectId !== project) replacements.set(row.id, crypto.randomUUID());
  }
  if (!replacements.size) return book;
  return {
    ...book,
    ...(book.edition && { edition: { ...book.edition,
      excluded: book.edition.excluded.map(id => replacements.get(id) ?? id) } }),
    chapters: book.chapters.map(ch => ({ ...ch, id: replacements.get(ch.id) ?? ch.id })),
    scenes: book.scenes.map(s => ({ ...s, chapterId: replacements.get(s.chapterId) ?? s.chapterId })),
  };
}

export async function recoverAsBook(book: StoryState, defaults: StoryState) {
  const id = crypto.randomUUID();
  const restored = await prepareImport({ ...defaults, ...book }, id);
  await db.transaction('rw', [db.stories, db.chapters, db.storySnapshots, db.syncQueue, db.syncMeta], async () => {
    await putStory({ ...defaults }, { projectId: id });
    await commitBook(id, defaults, defaults, restored);
  });
  return id;
}
