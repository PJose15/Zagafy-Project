import { workspaceLocal } from '@/lib/storage/workspace-storage';
import { practiceKey } from './practice';
import { getActiveProjectId } from '@/lib/projects/active-project';

export interface Bookmark {
  id: string;
  // Lexical keys change on every mount. Persist the child path instead.
  path?: number[];
  offset?: number;
}

const key = (project: string) => 'zagafy_bookmarks:' + project;

export function bookmarks(project = getActiveProjectId()): Bookmark[] {
  try {
    const list: unknown = JSON.parse(workspaceLocal.getItem(key(project)) ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.filter(mark => mark && typeof mark.id === 'string' &&
      (mark.path === undefined || (Array.isArray(mark.path) &&
        mark.path.every(Number.isSafeInteger) && Number.isSafeInteger(mark.offset))));
  } catch {
    return [];
  }
}

export function remember(id: string, project = getActiveProjectId(), position?: Omit<Bookmark, 'id'>) {
  const list = bookmarks(project);
  const previous = list.find(mark => mark.id === id);
  const current = position ? { id, ...position } : previous ?? { id };
  try {
    workspaceLocal.setItem(key(project), JSON.stringify([current, ...list.filter(mark => mark.id !== id)].slice(0, 30)));
  } catch { /* Editing is still available when local preferences are disabled. */ }
}

export function forgetBook(project: string) {
  try { workspaceLocal.removeItem(key(project)); workspaceLocal.removeItem(practiceKey(project)); } catch { /* optional */ }
}

/** A real bookmark only. Books without a reading position have no current chapter. */
export function bookmarkedChapter<T extends { id: string }>(chapters: T[], project: string) {
  const byId = new Map(chapters.map(ch => [ch.id, ch]));
  for (const mark of bookmarks(project)) {
    const chapter = byId.get(mark.id);
    if (chapter) return chapter;
  }
}

export function recentChapters<T extends { id: string }>(chapters: T[], marks = bookmarks()) {
  const byId = new Map(chapters.map(ch => [ch.id, ch]));
  const recent: T[] = [];
  for (const { id } of marks) {
    const chapter = byId.get(id);
    if (chapter) recent.push(chapter);
    byId.delete(id);
  }
  return [...recent, ...Array.from(byId.values()).reverse()];
}

export const writeUrl = (id: string) => '/write?chapter=' + encodeURIComponent(id);
