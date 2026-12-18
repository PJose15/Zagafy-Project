import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultState, type StoryState } from '@/lib/store';
import { db, clearAllStoryData, deleteProjectData } from '@/lib/storage/dexie-db';
import { AUTOMATIC_CAP, createSnapshot, getSnapshot, listSnapshots } from '@/lib/snapshot';
import { BookChanged, IncompleteBook, commitBook, openBook, prepareImport, recoverAsBook } from '@/lib/protection/ledger';
import { BookWriter } from '@/lib/protection/writer';
import { rescues } from '@/lib/protection/rescue';

const project = 'salt';
const draft = (content: string): StoryState => ({
  ...defaultState, title: 'The Salt Archive',
  chapters: [{ id: 'c', title: 'The crossing', content, summary: 'A departure' }],
  scenes: [{ id: 's', chapterId: 'c', title: 'Tide', content: '', summary: '' }],
});
const read = () => openBook(project, defaultState);
const save = (base: StoryState, next: StoryState, restore = false) => commitBook(project, defaultState, base, next, restore);
const original = draft('The sea was calm.');

beforeEach(async () => {
  localStorage.clear();
  await clearAllStoryData();
  await openBook(project, defaultState, true);
  await save(defaultState, original);
});

afterEach(() => { vi.restoreAllMocks(); });

describe('manuscript protection', () => {
  it('aborts the entire save when content storage fails and retries against the last complete book', async () => {
    const changed = { ...draft('New words'), title: 'New title' };
    const count = await db.syncQueue.count();
    vi.spyOn(db.chapters, 'bulkPut').mockRejectedValueOnce(new DOMException('Quota', 'QuotaExceededError'));
    await expect(save(original, changed, true)).rejects.toThrow();
    expect(await read()).toEqual(original);
    expect(await db.syncQueue.count()).toBe(count);
    expect(await listSnapshots(project)).toHaveLength(1);
    await save(original, changed, true);
    expect(await read()).toEqual(changed);
    const prior = (await listSnapshots(project)).find(item => item.kind === 'beforeRestore')!;
    expect((await getSnapshot(prior.id))?.payload).toEqual(original);
  });

  it('refuses a destructive restore if the safety copy cannot be written', async () => {
    vi.spyOn(db.storySnapshots, 'put').mockRejectedValueOnce(new Error('Disk full'));
    await expect(save(original, defaultState, true)).rejects.toThrow();
    expect(await read()).toEqual(original);
  });

  it('archives deleted chapters with their contents and scopes the sync delete to the correct book', async () => {
    localStorage.setItem('zagafy_active_project', 'other');
    const next = { ...original, chapters: [] };
    await save(original, next);
    const prior = (await listSnapshots(project)).find(item => item.kind === 'beforeRemoval')!;
    expect((await getSnapshot(prior.id))?.payload).toEqual(original);
    expect(await db.chapters.get('c')).toBeUndefined();
    expect((await db.syncQueue.toArray()).find(e => e.op === 'delete')).toMatchObject({ projectId: project, entityId: 'c' });
    await save(next, original, true);
    expect(await read()).toEqual(original);
  });

  it('rejects stale tabs and never resurrects a deleted book', async () => {
    const newer = draft('A newer tab');
    await save(original, newer);
    await expect(save(original, draft('Stale tab'))).rejects.toBeInstanceOf(BookChanged);
    expect(await read()).toEqual(newer);
    await deleteProjectData(project);
    await expect(save(newer, original)).rejects.toBeInstanceOf(BookChanged);
    expect(await db.stories.get(project)).toBeUndefined();
  });

  it('loads neither corrupt metadata nor a missing chapter as a new blank book', async () => {
    await db.chapters.delete('c');
    await expect(openBook(project, defaultState, true)).rejects.toBeInstanceOf(IncompleteBook);
    await db.stories.update(project, { data: '{' });
    await expect(openBook(project, defaultState, true)).rejects.toThrow();
    expect((await db.stories.get(project))?.data).toBe('{');
    const id = await recoverAsBook(original, defaultState);
    expect((await openBook(id, defaultState)).chapters[0].content).toBe('The sea was calm.');
    expect((await db.stories.get(project))?.data).toBe('{');
  });

  it('rekeys chapters and scene links when importing across projects', async () => {
    await openBook('other', defaultState, true);
    await expect(commitBook('other', defaultState, defaultState, original)).rejects.toBeInstanceOf(IncompleteBook);
    const prepared = await prepareImport(draft('A different ending'), 'other');
    expect(prepared.chapters[0].id).not.toBe('c');
    expect(prepared.scenes[0].chapterId).toBe(prepared.chapters[0].id);
    await commitBook('other', defaultState, defaultState, prepared);
    expect(await read()).toEqual(original);
  });

  it('rotates timed backups independently from named versions', async () => {
    const first = await createSnapshot(original, { storyId: project, name: 'Keep' });
    let previous = original;
    const now = Date.now();
    for (let index = 1; index <= AUTOMATIC_CAP + 2; index++) {
      vi.spyOn(Date, 'now').mockReturnValue(now + index * 610000);
      const next = draft('Version ' + index);
      await save(previous, next);
      previous = next;
    }
    await save(previous, draft('Same minute'));
    const entries = await listSnapshots(project);
    expect(entries.filter(entry => entry.kind)).toHaveLength(AUTOMATIC_CAP);
    expect(entries.find(entry => entry.id === first.id)).toBeTruthy();
    expect((await getSnapshot(entries[0].id))?.payload).toEqual(previous);
  });

  it('serializes overlapping writes and only clears the matching tab’s rescue after success', async () => {
    const one = new BookWriter(project, original, defaultState);
    const two = new BookWriter(project, original, defaultState);
    one.draft = draft('First');
    two.draft = draft('Other tab');
    two.safeguard();
    const pending = one.write();
    one.draft = draft('Last');
    one.safeguard();
    expect(rescues(project)).toHaveLength(2);
    const final = one.write();
    await pending;
    expect(rescues(project)).toHaveLength(2);
    await final;
    expect(await read()).toEqual(one.draft);
    expect(rescues(project).map(r => r.state)).toEqual([two.draft]);
    expect(one.dirty).toBe(false);
  });
});
