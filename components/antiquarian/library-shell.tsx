'use client';

import { useCallback, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import { MotionConfig } from 'motion/react';
import { StoryProvider } from '@/lib/store';
import { SessionProvider } from '@/lib/session';
import { ToastProvider } from '@/components/antiquarian/antiquarian-toast';
import { ConfirmProvider } from '@/components/antiquarian/parchment-modal';
import { ParchmentSidebar } from '@/components/antiquarian/parchment-sidebar';
import { BackToTop } from '@/components/antiquarian/back-to-top';
import { CardCatalog } from '@/components/catalog/card-catalog';
import { ShortcutsSheet } from '@/components/catalog/shortcuts-sheet';
import { RouteTitle } from '@/components/antiquarian/route-title';
import { VisiblePage } from '@/components/folio/visible-page';
import { WorkspaceController, useWorkspace } from '@/components/folio/preferences';
import { WorkspaceHeader } from '@/components/antiquarian/parchment-sidebar';
import { useSessionTracker } from '@/hooks/use-session-tracker';
import { useWordMilestones } from '@/hooks/use-word-milestones';
import { updateSessionFlowScore } from '@/lib/types/writing-session';
import type { FlowScore } from '@/lib/types/writing-session';
import { GamificationProvider } from '@/hooks/use-gamification';
import { AuthenticatedSyncProvider } from '@/lib/sync/authenticated-sync-provider';
import { AiStatusBanner } from '@/components/ai/ai-status-banner';
import { useProfile } from '@/hooks/use-profile';

const DiagnosticGate = dynamic(() => import('@/components/diagnostic/diagnostic-gate').then(m => m.DiagnosticGate));
const LevelUpCeremony = dynamic(() => import('@/components/gamification/level-up-ceremony').then(m => m.LevelUpCeremony), { ssr: false });
const FlowScoreModal = dynamic(() => import('@/components/writing-map/flow-score-modal').then(m => m.FlowScoreModal), { ssr: false });

function LibraryShellInner({ children }: { children: React.ReactNode }) {
  const { ritual, achievements } = useWorkspace();
  const pathname = usePathname();
  const writingOnly = ['/', '/write', '/projects', '/tools', '/story', '/assistant', '/writing-map', '/versions', '/publishing'].includes(pathname);
  const { pendingFlowScore, dismissFlowScore } = useSessionTracker();
  // A4: gold moments when the manuscript crosses a round word count.
  useWordMilestones(achievements);
  useEffect(() => {
    if (!achievements && pendingFlowScore) dismissFlowScore();
  }, [achievements, pendingFlowScore, dismissFlowScore]);

  const handleFlowSubmit = useCallback((sessionId: string, score: FlowScore) => {
    updateSessionFlowScore(sessionId, score).catch(() => { /* best effort */ });
    dismissFlowScore();
  }, [dismissFlowScore]);

  return (
    <>
      <RouteTitle />
      <ParchmentSidebar />
      <main
        id="main-content"
        className="folio-main flex-1 min-w-0 relative"
      >
        <WorkspaceHeader />
        {!writingOnly && <AiStatusBanner />}
        {ritual && ['/write', '/flow', '/manuscript'].includes(pathname) ? <DiagnosticGate>{children}</DiagnosticGate> : children}
      </main>
      {achievements && pendingFlowScore && (
        <FlowScoreModal
          sessionId={pendingFlowScore.sessionId}
          onSubmit={handleFlowSubmit}
          onDismiss={dismissFlowScore}
        />
      )}
      <BackToTop />
      <CardCatalog />
      <ShortcutsSheet />
      {achievements && <LevelUpCeremony />}
    </>
  );
}

export function LibraryShell({ children }: { children: React.ReactNode }) {
  const { profile } = useProfile();
  const syncEnabled =
    Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) &&
    process.env.NEXT_PUBLIC_DEPLOYMENT_MODE !== 'embed';
  // I18nProvider + ConsentBanner moved to the root layout (S1-I04) so
  // marketing/auth pages get them without mounting this heavy shell.
  return (
    <AuthenticatedSyncProvider enabled={syncEnabled}>
      <VisiblePage />
      <WorkspaceController />
      <StoryProvider>
        <SessionProvider>
          <GamificationProvider>
            <MotionConfig reducedMotion={profile?.preferences.reducedMotion ? 'always' : 'user'}>
              <ToastProvider>
                <ConfirmProvider>
                  <LibraryShellInner>{children}</LibraryShellInner>
                </ConfirmProvider>
              </ToastProvider>
            </MotionConfig>
          </GamificationProvider>
        </SessionProvider>
      </StoryProvider>
    </AuthenticatedSyncProvider>
  );
}
