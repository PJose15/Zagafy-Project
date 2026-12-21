/**
 * The original author's data stays at its original keys. Other authors get
 * separate keys, IndexedDB databases and message channels. Never retarget an
 * open document: pending saves and cleanup callbacks still belong to its author.
 */
const ROOT = 'zagafy.account:';
let pinned: { accountId: string; prefix: string } | undefined;

export function accountPrefix(accountId: string) {
  return ROOT + encodeURIComponent(accountId) + ':';
}

export function pinnedAccount() {
  return pinned?.accountId;
}

export function pinWorkspace(accountId: string, separate: boolean) {
  const prefix = separate ? accountPrefix(accountId) : '';
  if (!accountId || (pinned && (pinned.accountId !== accountId || pinned.prefix !== prefix))) {
    throw new Error('Open a fresh document to switch workspaces');
  }
  pinned = { accountId, prefix };
}

export function workspaceKey(key: string) {
  return (pinned?.prefix ?? '') + key;
}

// Resolve browser storage lazily. SSR and blocked-storage handling remain at
// the call site. Do not modify window.localStorage or third-party SDK storage.
function scopedStorage(read: () => Storage) {
  return {
    getItem: (key: string) => read().getItem(workspaceKey(key)),
    setItem: (key: string, value: string) => read().setItem(workspaceKey(key), value),
    removeItem: (key: string) => read().removeItem(workspaceKey(key)),
    keys() {
      const storage = read();
      const prefix = workspaceKey('');
      const keys: string[] = [];
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (key && (prefix ? key.startsWith(prefix) : !key.startsWith(ROOT))) keys.push(key.slice(prefix.length));
      }
      return keys;
    },
  };
}

export const workspaceLocal = scopedStorage(() => localStorage);
export const workspaceTab = scopedStorage(() => sessionStorage);
