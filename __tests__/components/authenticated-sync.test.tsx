import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AuthenticatedSyncProvider } from '@/lib/sync/authenticated-sync-provider';
import { getWorkspaceOwner } from '@/lib/sync/workspace-owner';

const auth = vi.hoisted(() => ({ id: 'owner', loaded: true, signOut: vi.fn(), count: vi.fn() }));
vi.mock('@clerk/nextjs', () => ({
  useClerk: () => ({ signOut: auth.signOut }),
  useUser: () => ({ isLoaded: auth.loaded, user: auth.id ? { id: auth.id } : null }),
}));
vi.mock('@/lib/storage/dexie-db', () => ({ db: { stories: { count: auth.count } } }));
vi.mock('@/lib/sync/sync-context', () => ({ SyncProvider: ({ children }: { children: React.ReactNode }) => children }));

const workspace = () => <AuthenticatedSyncProvider enabled><div>Private novel</div></AuthenticatedSyncProvider>;
beforeEach(() => {
  localStorage.clear();
  auth.id = 'owner';
  auth.loaded = true;
  auth.count.mockResolvedValue(0);
});
afterEach(() => { cleanup(); localStorage.clear(); });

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
