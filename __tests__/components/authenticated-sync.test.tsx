import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthenticatedSyncProvider, WorkspaceSignOut } from '@/lib/sync/authenticated-sync-provider';
import { getWorkspaceOwner } from '@/lib/sync/workspace-owner';

const auth = vi.hoisted(() => ({ id: 'owner', loaded: true, enabled: true, signOut: vi.fn(), count: vi.fn() }));
vi.mock('@clerk/nextjs', () => ({
  useClerk: () => ({ signOut: auth.signOut }),
  useUser: () => ({ isLoaded: auth.loaded, user: auth.id ? { id: auth.id } : null }),
}));
vi.mock('@/lib/storage/dexie-db', () => ({ db: { stories: { count: auth.count } } }));
vi.mock('@/lib/sync/sync-context', () => ({ useSync: () => ({ enabled: auth.enabled }), SyncProvider: ({ children }: { children: React.ReactNode }) => children }));

const workspace = () => <AuthenticatedSyncProvider enabled><div>Private novel</div></AuthenticatedSyncProvider>;
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { ready: true } }) }));
  auth.id = 'owner';
  auth.loaded = true;
  auth.enabled = true;
  auth.signOut.mockReset().mockResolvedValue(undefined);
  auth.count.mockResolvedValue(0);
});
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

it('keeps local writing available while account setup retries, scoped to the linked author', async () => {
  vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
  render(workspace());
  const button = await screen.findByRole('button', { name: 'Retry setup' });
  expect(screen.getByText('Private novel')).toBeTruthy();
  fireEvent.click(button);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry setup' })).toBeNull());
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenCalledWith('/api/account/ensure', expect.objectContaining({
    method: 'POST', headers: { 'x-zagafy-account': 'owner' },
  }));
});

it('lets the workspace owner leave from settings while keeping local books bound', async () => {
  render(<AuthenticatedSyncProvider enabled><WorkspaceSignOut /></AuthenticatedSyncProvider>);
  const button = await screen.findByRole('button', { name: 'Sign out' });
  auth.signOut.mockRejectedValueOnce(new Error('Offline'));
  fireEvent.click(button);
  await screen.findByRole('alert');
  expect(button.hasAttribute('disabled')).toBe(false);
  fireEvent.click(button);
  expect(auth.signOut).toHaveBeenLastCalledWith({ redirectUrl: '/welcome' });
  expect(getWorkspaceOwner()).toBe('owner');
});

it('omits sign-out on local workspaces', () => {
  auth.enabled = false;
  render(<WorkspaceSignOut />);
  expect(screen.queryByRole('button')).toBeNull();
});

it('withholds the store during sign-in, an account switch and sign-out', async () => {
  auth.loaded = false;
  const view = render(workspace());
  expect(screen.queryByText('Private novel')).toBeNull();
  auth.loaded = true;
  view.rerender(workspace());
  await screen.findByText('Private novel');
  auth.id = 'other';
  view.rerender(workspace());
  expect(screen.queryByText('Private novel')).toBeNull();
  await screen.findByRole('button', { name: 'Open my workspace' });
  expect(screen.queryByText('Private novel')).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(auth.signOut).toHaveBeenCalled();
  auth.id = '';
  view.rerender(workspace());
  expect(screen.queryByText('Private novel')).toBeNull();
  expect(getWorkspaceOwner()).toBe('owner');
  auth.id = 'owner';
  view.rerender(workspace());
  await screen.findByText('Private novel');
});

it('asks before linking pre-existing manuscripts on an unbound browser', async () => {
  auth.count.mockResolvedValue(1);
  render(workspace());
  const confirm = await screen.findByRole('button', { name: 'Link my books to this account' });
  expect(getWorkspaceOwner()).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  expect(screen.queryByText('Private novel')).toBeNull();
  fireEvent.click(confirm);
  await screen.findByText('Private novel');
  expect(getWorkspaceOwner()).toBe('owner');
});

it('keeps the manuscript closed if storage cannot be checked', async () => {
  auth.count.mockRejectedValue(new Error('blocked'));
  render(workspace());
  await screen.findByText(/Enable storage/);
  expect(screen.queryByText('Private novel')).toBeNull();
  expect(getWorkspaceOwner()).toBeNull();
});
