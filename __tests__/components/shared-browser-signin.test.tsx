import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthenticatedSyncProvider } from '@/lib/sync/authenticated-sync-provider';
import { db } from '@/lib/storage/dexie-db';
import { getActiveProjectId } from '@/lib/projects/active-project';
import { getWorkspaceOwner } from '@/lib/sync/workspace-owner';

vi.mock('@clerk/nextjs', () => ({
  useClerk: () => ({ signOut: vi.fn() }),
  useUser: () => ({ isLoaded: true, user: { id: 'author' } }),
}));

afterEach(() => {
  cleanup();
  db.close();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it('takes a new login straight to a separate workspace in a browser with an existing owner', async () => {
  localStorage.setItem('zagafy_workspace_sync_owner', 'previous');
  localStorage.setItem('zagafy_active_project', 'previous-project');
  const original = db;
  const count = vi.spyOn(original.stories, 'count');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { ready: true } }) }));
  function Desk() {
    return <p>{getWorkspaceOwner()} / {getActiveProjectId()}</p>;
  }
  render(<AuthenticatedSyncProvider enabled><Desk /></AuthenticatedSyncProvider>);
  await screen.findByText(/^author \//);
  expect(screen.queryByText(/previous-project|Private workspace/)).toBeNull();
  expect(count).not.toHaveBeenCalled();
  expect(original.isOpen()).toBe(false);
  expect(db.name).not.toEqual(original.name);
  expect(localStorage.getItem('zagafy_workspace_sync_owner')).toBe('previous');
  expect(localStorage.getItem('zagafy_active_project')).toBe('previous-project');
  expect(fetch).toHaveBeenCalledWith('/api/account/ensure', expect.objectContaining({
    headers: { 'x-zagafy-account': 'author' },
  }));
  expect(fetch).toHaveBeenCalledTimes(1);
});
