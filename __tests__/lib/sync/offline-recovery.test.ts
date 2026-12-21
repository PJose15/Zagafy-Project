import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { db, clearAllStoryData, deleteProjectData } from '@/lib/storage/dexie-db';
import { commitBook, openBook, prepareImport } from '@/lib/protection/ledger';
import { defaultState } from '@/lib/store';
import { applyCloudData } from '@/lib/sync/apply-cloud-data';
import { SyncEngine } from '@/lib/sync/sync-engine';
import { recordDelta } from '@/lib/sync/sync-queue';
import { getSnapshot, listSnapshots } from '@/lib/snapshot';

const project = 'book';
const timestamp = '2026-10-01T10:00:00.000Z';
const book = (content: string) => ({
  ...defaultState, title: 'El faro', chapters: [
    { id: 'z', title: 'Prólogo', content, summary: '' },
    { id: 'a', title: 'Epílogo', content: 'Fin.', summary: '' },
  ],
});
const pull = {
  storyId: 'server', story: null, serverTimestamp: timestamp, chapters: [], chapterVersions: [],
  storySnapshots: [], sessions: [], chatMessages: [], writerInsights: [], comments: [],
};
const response = (data: unknown) => Response.json({ data });
const read = () => openBook(project, defaultState);
let engine: SyncEngine;

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem('zagafy_active_project', project);
  await clearAllStoryData();
  await openBook(project, defaultState, true);
  await commitBook(project, defaultState, defaultState, book('Draft one'));
  await db.syncQueue.clear();
  await db.storySnapshots.clear();
  await db.syncMeta.put({ id: project, serverStoryId: 'server', lastPulledAt: null, lastPushedAt: null, serverStoryVersion: 1 });
  await db.chapters.update('z', { version: 1 });
  engine = new SyncEngine();
});
afterEach(() => { engine.destroy(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('rejects delayed cloud data after a newer version was saved by another tab', async () => {
  const later = '2026-10-01T10:01:00.000Z';
  await db.chapters.update('z', { version: 3, content: 'Latest revision' });
  await db.syncMeta.update(project, { serverStoryVersion: 3, lastPulledAt: later });
  await applyCloudData({ ...pull, story: { state: { ...book(''), title: 'Old' }, version: 2 },
    chapters: [{ id: 'z', content: 'Old revision', version: 2 }] }, project);
  expect(await read()).toEqual(book('Latest revision'));
  expect(await db.syncMeta.get(project)).toMatchObject({ serverStoryVersion: 3, lastPulledAt: later });
  await applyCloudData({ ...pull, serverTimestamp: '2026-10-01T10:02:00.000Z',
    story: { state: { ...book(''), title: 'Old' }, version: 2 }, chapters: [{ id: 'z', content: 'Old', version: 2 }] }, project);
  expect(await read()).toEqual(book('Latest revision'));
});

it('keeps the new draft when the author types during an earlier conflict response', async () => {
  await recordDelta('chapter', 'z', 'upsert');
  const conflict = { entityType: 'chapter', entityId: 'z', serverPayload: { id: 'z', version: 2, content: 'Remote' } };
  const network = vi.fn().mockImplementationOnce(async () => {
    await commitBook(project, defaultState, await read(), book('Last line written in flight'));
    return response({ applied: 0, conflicts: [conflict], serverTimestamp: timestamp });
  }).mockImplementation(() => response(pull));
  vi.stubGlobal('fetch', network);
  await engine.syncNow();
  expect((await read()).chapters[0].content).toBe('Last line written in flight');
  expect((await db.syncQueue.toArray()).some(row => row.entityId === 'z')).toBe(true);
  network.mockImplementationOnce(async (_url, init) => {
    const { deltas } = JSON.parse(init.body);
    expect(deltas.find((d: { entityId: string }) => d.entityId === 'z').payload.content).toBe('Last line written in flight');
    return response({ applied: deltas.length - 1, conflicts: [conflict], serverTimestamp: timestamp });
  });
  await engine.syncNow();
  expect((await read()).chapters[0].content).toBe('Remote');
  const recovered = (await listSnapshots(project)).find(item => item.name.startsWith('Sync conflict'));
  expect((await getSnapshot(recovered!.id))?.payload.chapters[0].content).toBe('Last line written in flight');
  expect((await db.chapterVersions.toArray()).some(v => JSON.parse(v.data).content === 'Last line written in flight')).toBe(true);
  expect(await db.syncQueue.count()).toBe(0);
});

it('rolls back the whole acknowledgement if the second recovery copy cannot be saved', async () => {
  await commitBook(project, defaultState, await read(), book('Offline revision'));
  const queue = await db.syncQueue.count();
  const conflicts = [
    { entityType: 'story', entityId: 'server', serverPayload: { ...book(''), title: 'Remote', version: 2 } },
    { entityType: 'chapter', entityId: 'z', serverPayload: { id: 'z', content: 'Remote', version: 2 } },
  ];
  vi.stubGlobal('fetch', vi.fn(async () => response({ applied: 0, conflicts, serverTimestamp: timestamp })));
  vi.spyOn(db.chapterVersions, 'put').mockRejectedValueOnce(new Error('No space'));
  await engine.syncNow();
  expect(engine.getStatus()).toBe('error');
  expect(await read()).toEqual(book('Offline revision'));
  expect(await db.syncMeta.get(project)).toMatchObject({ lastPushedAt: null, serverStoryVersion: 1 });
  expect(await db.syncQueue.count()).toBe(queue);
  expect(await db.storySnapshots.count()).toBe(0);
});

it('sends the last observed chapter version with an offline deletion', async () => {
  await db.chapters.update('z', { version: 7 });
  await commitBook(project, defaultState, await read(), { ...book(''), chapters: book('').chapters.slice(1) });
  const network = vi.fn().mockResolvedValue(new Response('', { status: 503 }));
  vi.stubGlobal('fetch', network);
  await engine.syncNow();
  const { deltas } = JSON.parse(network.mock.calls[0][1].body);
  expect(deltas).toContainEqual(expect.objectContaining({ entityId: 'z', op: 'delete', baseVersion: 7 }));
});

it('restores a cloud deletion in manuscript order with a fresh chapter id and an undo copy', async () => {
  await applyCloudData({ ...pull, tombstones: [{ entityType: 'chapter', entityId: 'z', deletedAt: timestamp }] }, project);
  const prior = (await getSnapshot((await listSnapshots(project))[0].id))!.payload;
  expect(prior.chapters.map(ch => ch.id)).toEqual(['z', 'a']);
  const replacement = await prepareImport(prior, project);
  await commitBook(project, defaultState, await read(), replacement, true);
  const current = await read();
  expect(current.chapters[0].id).not.toBe('z');
  expect(current.chapters.map(ch => ch.content)).toEqual(['Draft one', 'Fin.']);
  expect(await db.chapters.get('z')).toBeUndefined();
  expect(current).not.toHaveProperty('deletionRecoveryRecords');
  expect((await listSnapshots(project)).some(s => s.kind === 'beforeRestore')).toBe(true);
});

it('reports a failed pull even when the local queue was empty', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
  await engine.syncNow();
  expect(engine.getStatus()).toBe('error');
});

it('retains an unreadable queued manuscript for recovery instead of acknowledging it', async () => {
  await db.stories.update(project, { data: '{' });
  await recordDelta('story', project, 'upsert');
  const network = vi.fn(async () => response(pull));
  vi.stubGlobal('fetch', network);
  await engine.syncNow();
  expect(network).not.toHaveBeenCalled();
  expect(await db.syncQueue.count()).toBe(1);
  expect(engine.getStatus()).toBe('error');
});

it('cannot upload chapter content from another local book via an old queued id', async () => {
  await db.chapters.update('z', { projectId: 'different' });
  await recordDelta('chapter', 'z', 'upsert');
  const network = vi.fn(async () => response(pull));
  vi.stubGlobal('fetch', network);
  await engine.syncNow();
  expect(network).not.toHaveBeenCalled();
  expect(await db.syncQueue.count()).toBe(1);
});

it('keeps a removed project deleted when a delayed download arrives', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => {
    await deleteProjectData(project);
    return response({ ...pull, accountId: 'owner', story: { state: book(''), version: 3 },
      chapters: [{ id: 'z', content: 'Old response', version: 3 }] });
  }));
  engine.destroy();
  engine = new SyncEngine({ accountId: 'owner' });
  await engine.syncNow();
  expect(await db.stories.get(project)).toBeUndefined();
  expect(await db.syncMeta.get(project)).toBeUndefined();
  expect(await db.chapters.get('z')).toBeUndefined();
});

it.each([
  { accountId: 'other', storyId: 'server' },
  { accountId: 'owner', storyId: 'different' },
  { accountId: undefined, storyId: undefined },
])('retains local changes for a mismatched push or deletion receipt ($accountId, $storyId)', async scope => {
  engine.destroy();
  engine = new SyncEngine({ accountId: 'owner' });
  await recordDelta('chapter', 'z', 'upsert');
  const network = vi.fn()
    .mockResolvedValueOnce(response({ ...scope, applied: 1, conflicts: [], serverTimestamp: timestamp }))
    .mockResolvedValueOnce(new Response(null, { status: 410 }))
    .mockResolvedValueOnce(response({ ...pull, ...scope, storyDeletedAt: timestamp }));
  vi.stubGlobal('fetch', network);
  for (let i = 0; i < 2; i++) {
    await engine.syncNow();
    expect(engine.getStatus()).toBe('error');
    expect(await db.syncQueue.count()).toBe(1);
    const meta = await db.syncMeta.get(project);
    expect(meta?.lastPushedAt).toBeNull();
    expect(meta?.serverDeletedAt).toBeFalsy();
    expect((await read()).chapters[0].content).toBe('Draft one');
  }
  expect(network).toHaveBeenCalledTimes(3);
});

it('retries after a provider outage and accepts a matching receipt for the same book', async () => {
  engine.destroy();
  engine = new SyncEngine({ accountId: 'owner' });
  await recordDelta('chapter', 'z', 'upsert');
  const network = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(response({ storyId: 'server', accountId: 'owner', applied: 1, conflicts: [], serverTimestamp: timestamp }))
    .mockResolvedValueOnce(response({ ...pull, accountId: 'owner' }));
  vi.stubGlobal('fetch', network);
  await engine.syncNow();
  expect(await db.syncQueue.count()).toBe(1);
  await engine.syncNow();
  expect(engine.getStatus()).toBe('idle');
  expect(await db.syncQueue.count()).toBe(0);
  expect((await db.syncMeta.get(project))?.lastPushedAt).toBe(timestamp);
  expect((await read()).chapters[0].content).toBe('Draft one');
});
