import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { db } from '@/lib/storage/dexie-db';
import { CloudStatus } from '@/components/protection/cloud-status';

const actions = vi.hoisted(() => ({ enabled: true, status: 'idle', syncNow: vi.fn(), saveNow: vi.fn() }));
vi.mock('@/lib/sync/sync-context', () => ({ useSync: () => actions }));
vi.mock('@/lib/store', () => ({ useStory: () => ({ projectId: 'book', saveStatus: 'saved', saveNow: actions.saveNow }) }));

beforeEach(async () => {
  actions.enabled = true;
  actions.status = 'idle';
  actions.saveNow.mockReset().mockResolvedValue(undefined);
  actions.syncNow.mockReset().mockResolvedValue(undefined);
  await db.syncMeta.clear();
  await db.syncQueue.clear();
});
afterEach(cleanup);

it('shows only the current book queue and updates after an acknowledgement', async () => {
  await db.syncQueue.put({ id: 'foreign', projectId: 'other', entityType: 'story', entityId: 'other', timestamp: 1, op: 'upsert' });
  render(<CloudStatus/>);
  await screen.findByText('No cloud copy confirmed yet.');
  await db.syncQueue.put({ id: 'local', projectId: 'book', entityType: 'chapter', entityId: 'ch', timestamp: 2, op: 'upsert' });
  await screen.findByText(/Changes are waiting/);
  fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
  await waitFor(() => expect(actions.syncNow).toHaveBeenCalledTimes(1));
  expect(actions.saveNow.mock.invocationCallOrder[0]).toBeLessThan(actions.syncNow.mock.invocationCallOrder[0]);
  await db.syncMeta.put({ id: 'book', serverStoryId: 's', lastPulledAt: null, lastPushedAt: new Date().toISOString() });
  await db.syncQueue.delete('local');
  await screen.findByText(/No changes waiting/);
  await db.syncMeta.update('book', { serverDeletedAt: new Date().toISOString() });
  await screen.findByText(/removed from the cloud/);
  expect(screen.queryByRole('button')).toBeNull();
});

it('offers a retry after a sync error but stops before uploading when local save fails', async () => {
  actions.status = 'error';
  actions.saveNow.mockRejectedValueOnce(new Error('No space'));
  render(<CloudStatus/>);
  await screen.findByText(/Sync paused/);
  fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
  await screen.findByText(/Save failed/);
  expect(actions.syncNow).not.toHaveBeenCalled();
});

it('hides controls in a local workspace and disables retry while offline', () => {
  actions.enabled = false;
  const { rerender } = render(<CloudStatus/>);
  expect(screen.queryByRole('button')).toBeNull();
  actions.enabled = true;
  actions.status = 'offline';
  rerender(<CloudStatus/>);
  expect(screen.getByRole('button').hasAttribute('disabled')).toBe(true);
});
