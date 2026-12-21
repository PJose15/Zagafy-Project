import { accountPrefix, pinWorkspace, pinnedAccount, workspaceKey, workspaceLocal } from '@/lib/storage/workspace-storage';
import { db, selectWorkspaceDatabase } from '@/lib/storage/dexie-db';
import { PROFILE_CHANGED_EVENT } from '@/lib/profiles/profile';

const KEY = 'zagafy_workspace_sync_owner';
const EVENT = 'zagafy:workspace-owner';
const NOTEBOOK_SCOPE = 'zagafy_notebook_scope';

export function getWorkspaceOwner(): string | null {
  try { return workspaceLocal.getItem(KEY); } catch { return null; }
}

export function subscribeWorkspaceOwner(listener: () => void): () => void {
  window.addEventListener('storage', listener);
  window.addEventListener(EVENT, listener);
  return () => { window.removeEventListener('storage', listener); window.removeEventListener(EVENT, listener); };
}

/** Never rebind an existing workspace, even after a change of Clerk session. */
export function workspaceAllowsSync(userId: string): boolean {
  if (!userId || (pinnedAccount() && pinnedAccount() !== userId)) return false;
  try {
    const owner = workspaceLocal.getItem(KEY);
    if (owner && owner !== userId) return false;
    if (!owner) {
      workspaceLocal.setItem(KEY, userId);
      window.dispatchEvent(new Event(EVENT));
    }
    return workspaceLocal.getItem(KEY) === userId;
  } catch {
    return false;
  }
}

export function forgetNotebookScope() {
  try { sessionStorage.removeItem(NOTEBOOK_SCOPE); } catch { /* No offline access. */ }
}

export type WorkspaceStatus = 'ready' | 'confirm' | 'switch' | 'error';

/**
 * Reserve the unprefixed database for its original owner. A second login
 * never needs to inspect, copy, clear, migrate or upload the original books.
 * Resolve concurrent first visits under a browser-wide lock where available.
 */
export async function prepareWorkspace(
  userId: string,
  current: () => boolean,
  linkExisting = false,
): Promise<WorkspaceStatus> {
  async function prepare(): Promise<WorkspaceStatus> {
    if (!userId || !current()) return 'error';
    if (pinnedAccount() && pinnedAccount() !== userId) return 'switch';
    const original = localStorage.getItem(KEY);
    const personal = localStorage.getItem(accountPrefix(userId) + KEY);
    const separate = Boolean(personal || (original && original !== userId));
    if (personal && personal !== userId) return 'error';

    if (!original && !separate && !linkExisting) {
      const count = await db.stories.count();
      if (!current()) return 'error';
      if (localStorage.getItem(KEY)) return 'switch';
      if (count || localStorage.getItem('zagafy_state') || localStorage.getItem('story_memory_state')) return 'confirm';
    }
    if (!current()) return 'error';
    pinWorkspace(userId, separate);
    if (separate) selectWorkspaceDatabase();
    if (!workspaceAllowsSync(userId)) return 'error';
    // The static notebook is a same-tab, offline copy. Never put an account
    // identifier in the URL or infer the current author from another tab.
    try { sessionStorage.setItem(NOTEBOOK_SCOPE, workspaceKey('')); } catch { /* Optional. */ }
    window.dispatchEvent(new Event(PROFILE_CHANGED_EVENT));
    return 'ready';
  }

  try {
    if (navigator.locks?.request) return await navigator.locks.request(KEY, prepare);
    return await prepare();
  } catch {
    return 'error';
  }
}
