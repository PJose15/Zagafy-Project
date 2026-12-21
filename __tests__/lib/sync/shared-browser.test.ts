import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';

const binding = 'zagafy_workspace_sync_owner';

// Re-import client modules as on a full page load. IndexedDB and Web Storage
// intentionally outlive each document, including when two tabs overlap.
async function visit(account: string) {
  vi.resetModules();
  const owner = await import('@/lib/sync/workspace-owner');
  const database = await import('@/lib/storage/dexie-db');
  const storage = await import('@/lib/storage/workspace-storage');
  const project = await import('@/lib/projects/active-project');
  const rescue = await import('@/lib/protection/rescue');
  const profile = await import('@/lib/profiles/profile');
  expect(await owner.prepareWorkspace(account, () => true)).toBe('ready');
  expect(owner.getWorkspaceOwner()).toBe(account);
  return { ...database, ...owner, ...storage, ...project, ...rescue, ...profile };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

it('opens a second desk without reading or transferring the original books, pending sync or recovery data', async () => {
  const original = await visit('first');
  expect(original.db.name).toBe('zagafy');
  original.setActiveProjectId('first-book');
  await original.db.stories.put({ id: 'first-book', data: '{"title":"First"}', updatedAt: 1 });
  await original.db.syncQueue.put({ id: 'change', entityType: 'story', entityId: 'first-book', op: 'upsert', timestamp: 1 });
  await original.db.cloudDeleteQueue.put({ id: 'receipt', accountId: 'first', projectId: 'old', createdAt: 1 });
  original.saveProfile({ displayName: 'First author' });
  localStorage.setItem('zagafy_state', '{"title":"Legacy","chapters":[]}');
  localStorage.setItem('zagafy_rescue:book:1', JSON.stringify({ at: 1, state: { title: 'Rescue' } }));
  localStorage.setItem('zagafy_notebook:book', 'First page');
  sessionStorage.setItem('zagafy_author_beta_v1', 'first feedback');

  const second = await visit('second');
  expect(second.db.name).not.toBe(original.db.name);
  expect(second.workspaceKey('zagafy_sync')).not.toBe(original.workspaceKey('zagafy_sync'));
  expect(second.workspaceAllowsSync('first')).toBe(false);
  expect(second.getActiveProjectId()).not.toBe('first-book');
  expect(second.getProfileSnapshot().displayName).toBe('Writer');
  expect(second.workspaceTab.getItem('zagafy_author_beta_v1')).toBeNull();
  expect(second.rescues('book')).toEqual([]);
  second.clearRecovery();
  await second.migrateFromLocalStorage();
  expect(await second.db.stories.count()).toBe(0);
  expect(await second.db.syncQueue.count()).toBe(0);
  expect(await second.db.cloudDeleteQueue.count()).toBe(0);
  second.setActiveProjectId('second-book');
  await second.db.stories.put({ id: 'second-book', data: '{"title":"Second"}', updatedAt: 2 });
  second.saveProfile({ displayName: 'Second author' });
  second.workspaceLocal.setItem('zagafy_notebook:book', 'Second page');
  expect(localStorage.getItem(binding)).toBe('first');
  expect(localStorage.getItem('zagafy_state')).toContain('Legacy');
  expect(original.getActiveProjectId()).toBe('first-book');
  expect(original.rescues('book')).toHaveLength(1);
  expect(original.workspaceLocal.getItem('zagafy_notebook:book')).toBe('First page');
  expect(await original.db.syncQueue.count()).toBe(1);
  expect(await original.db.cloudDeleteQueue.count()).toBe(1);

  const returning = await visit('second');
  expect(returning.getActiveProjectId()).toBe('second-book');
  expect(returning.getProfileSnapshot().displayName).toBe('Second author');
  expect(await returning.db.stories.toCollection().primaryKeys()).toEqual(['second-book']);
  const firstAgain = await visit('first');
  expect(firstAgain.getActiveProjectId()).toBe('first-book');
  expect(firstAgain.getProfileSnapshot().displayName).toBe('First author');
  expect(await firstAgain.db.stories.toCollection().primaryKeys()).toEqual(['first-book']);
  firstAgain.clearRecovery();
  expect(returning.workspaceLocal.getItem('zagafy_notebook:book')).toBe('Second page');
  for (const tab of [original, second, returning, firstAgain]) tab.db.close();
});

it('never retargets a mounted workspace or lets a stale provisioning check claim it', async () => {
  vi.resetModules();
  const owner = await import('@/lib/sync/workspace-owner');
  expect(await owner.prepareWorkspace('stale', () => false)).toBe('error');
  expect(localStorage.getItem(binding)).toBeNull();
  localStorage.setItem(binding, 'first');
  const other = await visit('second');
  expect(await other.prepareWorkspace('third', () => true)).toBe('switch');
  expect(other.getWorkspaceOwner()).toBe('second');
  expect(other.workspaceAllowsSync('third')).toBe(false);
  expect(localStorage.getItem(binding)).toBe('first');
  expect(sessionStorage.getItem('zagafy_notebook_scope')).toBe(other.workspaceKey(''));
  other.forgetNotebookScope();
  expect(sessionStorage.getItem('zagafy_notebook_scope')).toBeNull();
  other.db.close();
});
