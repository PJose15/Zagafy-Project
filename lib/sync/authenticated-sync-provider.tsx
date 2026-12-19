'use client';
import Link from 'next/link';
import { useClerk, useUser } from '@clerk/nextjs';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { db } from '@/lib/storage/dexie-db';
import { SyncProvider } from './sync-context';
import { workspaceAllowsSync, getWorkspaceOwner, subscribeWorkspaceOwner } from './workspace-owner';

function SignedInSync({ children }: { children: React.ReactNode }) {
  const { isLoaded, user } = useUser();
  const userId = user?.id;
  const t = useTranslations('sync');
  const owner = useSyncExternalStore(subscribeWorkspaceOwner, getWorkspaceOwner, () => null);
  const { signOut } = useClerk();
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
  if (owner === userId) return <SyncProvider key={userId} accountId={userId} enabled>{children}</SyncProvider>;
  return (
    <main className="mx-auto max-w-lg space-y-5 p-8">
      <h1 className="text-2xl">{t('privateWorkspace')}</h1>
      <p role="status">{t(owner ? 'workspaceAccountNotice' : prompt === 'confirm' ? 'confirmWorkspace' : 'storageRequired')}</p>
      {!owner && prompt === 'confirm' && (
        <button className="block rounded border p-3" onClick={() => {
          if (!workspaceAllowsSync(userId)) setPrompt('error');
        }}>{t('linkWorkspace')}</button>
      )}
      <button className="block underline p-3" onClick={() => void signOut({ redirectUrl: '/welcome' })}>{t('signOutAccount')}</button>
    </main>
  );
}

/** Mount Clerk hooks only when the root layout has a ClerkProvider. */
export function AuthenticatedSyncProvider({ children, enabled }: { children: React.ReactNode; enabled: boolean }) {
  return enabled ? <SignedInSync>{children}</SignedInSync> : <SyncProvider enabled={false}>{children}</SyncProvider>;
}
