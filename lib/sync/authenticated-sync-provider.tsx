'use client';
import Link from 'next/link';
import { useClerk, useUser } from '@clerk/nextjs';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { db } from '@/lib/storage/dexie-db';
import { SyncProvider, useSync } from './sync-context';
import { workspaceAllowsSync, getWorkspaceOwner, subscribeWorkspaceOwner } from './workspace-owner';

function SignOutAction() {
  const t = useTranslations('sync');
  const { signOut } = useClerk();
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  async function leave() {
    setPending(true);
    setFailed(false);
    try {
      await signOut({ redirectUrl: '/welcome' });
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return (
    <div>
      <button type="button" className="block underline p-3" disabled={pending} onClick={leave}>
        {t('signOutAccount')}
      </button>
      {failed && <p role="alert">{t('signOutFailed')}</p>}
    </div>
  );
}

/** Local and embedded workspaces have no Clerk provider. */
export function WorkspaceSignOut() {
  const { enabled } = useSync();
  return enabled ? <SignOutAction /> : null;
}

/** Repair delayed provisioning in the background. Never gate local writing on a network request. */
function AccountSetup({ accountId }: { accountId: string }) {
  const t = useTranslations('sync');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const retry = () => setAttempt(n => n + 1);
    const ensure = async () => {
      try {
        const response = await fetch('/api/account/ensure', {
          method: 'POST', cache: 'no-store', redirect: 'error', signal: controller.signal,
          headers: { 'x-zagafy-account': accountId },
        });
        const ready = response.ok && (await response.json()).data?.ready === true;
        if (!controller.signal.aborted) setFailed(!ready);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    };
    if (navigator.onLine) void ensure();
    window.addEventListener('online', retry);
    return () => {
      controller.abort();
      window.removeEventListener('online', retry);
    };
  }, [accountId, attempt]);
  if (!failed) return null;
  return (
    <aside className="px-4 py-2 text-sm" role="status">
      {t('setupPending')}{' '}
      <button type="button" className="underline p-2" onClick={() => setAttempt(n => n + 1)}>
        {t('retrySetup')}
      </button>
    </aside>
  );
}

function SignedInSync({ children }: { children: React.ReactNode }) {
  const { isLoaded, user } = useUser();
  const userId = user?.id;
  const t = useTranslations('sync');
  const owner = useSyncExternalStore(subscribeWorkspaceOwner, getWorkspaceOwner, () => null);
  const [prompt, setPrompt] = useState<'confirm' | 'error'>();
  useEffect(() => {
    if (!isLoaded || !userId || owner) return;
    let current = true;
    async function checkBooks(id: string) {
      try {
        const count = await db.stories.count();
        if (!current) return;
        if (count || localStorage.getItem('zagafy_state') || localStorage.getItem('story_memory_state')) {
          setPrompt('confirm');
        } else if (!workspaceAllowsSync(id)) setPrompt('error');
      } catch {
        if (current) setPrompt('error');
      }
    }
    void checkBooks(userId);
    return () => { current = false; };
  }, [isLoaded, userId, owner]);

  // The story store must never hydrate under a different or unresolved identity.
  if (!isLoaded || (userId && !owner && !prompt)) return <p role="status">{t('checkingAccount')}</p>;
  if (!userId) return <main className="p-6"><Link href="/sign-in">{t('signInAgain')}</Link></main>;
  if (owner === userId) return (
    <SyncProvider key={userId} accountId={userId} enabled>
      <AccountSetup accountId={userId} />
      {children}
    </SyncProvider>
  );
  return (
    <main className="mx-auto max-w-lg space-y-5 p-8">
      <h1 className="text-2xl">{t('privateWorkspace')}</h1>
      <p role="status">{t(owner ? 'workspaceAccountNotice' : prompt === 'confirm' ? 'confirmWorkspace' : 'storageRequired')}</p>
      {!owner && prompt === 'confirm' && (
        <button className="block rounded border p-3" onClick={() => {
          if (!workspaceAllowsSync(userId)) setPrompt('error');
        }}>{t('linkWorkspace')}</button>
      )}
      <SignOutAction />
    </main>
  );
}

/** Mount Clerk hooks only when the root layout has a ClerkProvider. */
export function AuthenticatedSyncProvider({ children, enabled }: { children: React.ReactNode; enabled: boolean }) {
  return enabled ? <SignedInSync>{children}</SignedInSync> : <SyncProvider enabled={false}>{children}</SyncProvider>;
}
