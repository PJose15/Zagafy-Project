'use client';
import Link from 'next/link';
import { WorkspaceLighting } from '@/components/folio/preferences';
import { useClerk, useUser } from '@clerk/nextjs';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { SyncProvider, useSync } from './sync-context';
import { prepareWorkspace, getWorkspaceOwner, subscribeWorkspaceOwner, forgetNotebookScope, type WorkspaceStatus } from './workspace-owner';

function SignOutAction() {
  const t = useTranslations('sync');
  const { signOut } = useClerk();
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  async function leave() {
    setPending(true);
    setFailed(false);
    try {
      forgetNotebookScope();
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
  useEffect(() => {
    if (isLoaded && !userId) forgetNotebookScope();
  }, [isLoaded, userId]);
  if (!isLoaded) return <p role="status">{t('checkingAccount')}</p>;
  if (!userId) return <main className="p-6"><Link href="/sign-in">{t('signInAgain')}</Link></main>;
  return <AuthorWorkspace key={userId} userId={userId}>{children}</AuthorWorkspace>;
}

function AuthorWorkspace({ userId, children }: { userId: string; children: React.ReactNode }) {
  const t = useTranslations('sync');
  const owner = useSyncExternalStore(subscribeWorkspaceOwner, getWorkspaceOwner, () => null);
  const [status, setStatus] = useState<WorkspaceStatus>();
  const [link, setLink] = useState(false);
  useEffect(() => {
    let current = true;
    forgetNotebookScope();
    void prepareWorkspace(userId, () => current, link).then(result => {
      if (current) setStatus(result);
    });
    return () => { current = false; };
  }, [userId, link]);

  // No story store, account request or sync engine until both checks pass.
  if (!status) return <p role="status">{t('checkingAccount')}</p>;
  if (status === 'ready' && owner === userId) return (
    <SyncProvider key={userId} accountId={userId} enabled>
      <AccountSetup accountId={userId} />
      {children}
    </SyncProvider>
  );
  const confirm = status === 'confirm' && !owner;
  const reopen = status !== 'error' && !confirm;
  return (
    <main id="main-content" className="folio-main folio flex-1 grid place-items-center p-6">
      <WorkspaceLighting />
      <section className="max-w-lg space-y-5 rounded border border-[var(--line)] bg-[var(--page)] p-8">
        <h1 className="font-serif text-3xl">{t('privateWorkspace')}</h1>
        <p role="status">{t(confirm ? 'confirmWorkspace' : reopen ? 'workspaceAccountNotice' : 'storageRequired')}</p>
        {confirm && (
          <button className="f-button primary" onClick={() => {
            setStatus(undefined);
            setLink(true);
          }}>{t('linkWorkspace')}</button>
        )}
        {reopen && (
          <button type="button" className="f-button primary" onClick={() => window.location.reload()}>
            {t('openWorkspace')}
          </button>
        )}
        <SignOutAction />
      </section>
    </main>
  );
}

/** Mount Clerk hooks only when the root layout has a ClerkProvider. */
export function AuthenticatedSyncProvider({ children, enabled }: { children: React.ReactNode; enabled: boolean }) {
  return enabled ? <SignedInSync>{children}</SignedInSync> : <SyncProvider enabled={false}>{children}</SyncProvider>;
}
