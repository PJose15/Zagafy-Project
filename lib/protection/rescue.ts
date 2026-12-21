import { workspaceLocal } from '@/lib/storage/workspace-storage';
import type { StoryState } from '@/lib/store';

export const RESCUE = 'zagafy_rescue:';
export const NOTEBOOK = 'zagafy_notebook:';
export const RESCUE_CHANGED = 'zagafy:rescue';
export interface Rescue { key: string; at: number; state: StoryState }

export function rescues(project: string): Rescue[] {
  const entries: Rescue[] = [];
  try {
    for (const key of workspaceLocal.keys()) {
      if (!key.startsWith(RESCUE + project + ':')) continue;
      try {
        const data = JSON.parse(workspaceLocal.getItem(key) || '');
        if (data && data.state && Number.isFinite(data.at)) entries.push({ key, at: data.at, state: data.state });
      } catch { /* A damaged entry must not hide the remaining copies. */ }
    }
  } catch { /* Browser storage blocked. */ }
  return entries.sort((a, b) => b.at - a.at);
}

export function putRescue(key: string, state: StoryState) {
  try {
    workspaceLocal.setItem(key, JSON.stringify({ at: Date.now(), state }));
    window.dispatchEvent(new Event(RESCUE_CHANGED));
    return true;
  } catch { return false; }
}

export function removeRescue(key: string) {
  try {
    workspaceLocal.removeItem(key);
    window.dispatchEvent(new Event(RESCUE_CHANGED));
  } catch { /* Keeping a duplicate is safer than losing a draft. */ }
}

export function clearRecovery(project?: string) {
  try {
    for (const key of workspaceLocal.keys()) {
      if (key.startsWith(project ? RESCUE + project + ':' : RESCUE) ||
          (project ? key === NOTEBOOK + project : key.startsWith(NOTEBOOK))) workspaceLocal.removeItem(key);
    }
  } catch { /* optional browser storage */ }
}

export function downloadBook(state: StoryState) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  link.href = url;
  link.download = (state.title || 'Zagafy').replace(/[^\p{L}\p{N} -]/gu, '_') + '-' + new Date().toISOString().slice(0, 10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
