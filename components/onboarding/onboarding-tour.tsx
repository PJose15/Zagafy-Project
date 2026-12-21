'use client';

import { workspaceLocal } from '@/lib/storage/workspace-storage';
import { useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { TourProvider, type StylesObj } from '@reactour/tour';

const TOUR_STORAGE_KEY = 'zagafy_tour_completed';

// Selector + translation key per step. Content is resolved from the `tour`
// message namespace so the tour is localized (previously hardcoded English).
const TOUR_STEP_DEFS = [
  { selector: '.tool-grid [href="/write"]', key: 'manuscript' },
  { selector: '.tool-grid [href="/flow"]', key: 'flow' },
  { selector: '.tool-grid [href="/assistant"]', key: 'assistant' },
  { selector: '.tool-grid [href="/story-brain"]', key: 'storyBrain' },
  { selector: '.tool-grid [href="/settings"]', key: 'settings' },
] as const;

const tourStyles = {
  popover: (base: Record<string, unknown>) => ({
    ...base,
    backgroundColor: 'var(--page)',
    color: 'var(--ink)',
    borderRadius: '12px',
    border: '1px solid rgba(90, 61, 30, 0.3)',
    boxShadow: '0 10px 25px rgba(44, 30, 15, 0.20), 0 4px 10px rgba(44, 30, 15, 0.12)',
    fontFamily: 'serif',
    padding: '20px',
  }),
  maskArea: (base: Record<string, unknown>) => ({
    ...base,
    rx: 8,
  }),
  badge: (base: Record<string, unknown>) => ({
    ...base,
    backgroundColor: '#c49b48',
    color: '#281d17',
    fontFamily: 'serif',
    fontWeight: '600',
  }),
  controls: (base: Record<string, unknown>) => ({
    ...base,
    marginTop: '16px',
  }),
  close: (base: Record<string, unknown>) => ({
    ...base,
    color: 'var(--muted)',
    // WCAG 2.2 (2.5.8) target size: keep the glyph small but give it a
    // 24x24 clickable box via padding + box-sizing.
    width: '24px',
    height: '24px',
    padding: '6px',
    boxSizing: 'border-box',
    top: '10px',
    right: '10px',
  }),
  dot: (base: Record<string, unknown>, state: { current?: boolean }) => ({
    ...base,
    backgroundColor: state?.current ? '#c49b48' : '#e4cfa0',
    // Full shorthand (not borderColor): reactour's base style sets `border`,
    // and React warns when shorthand + longhand target the same property.
    border: '1px solid #c49b48',
    // WCAG 2.2 (2.5.8): 12px dots with 6px side margin put target centers
    // ~24px apart, satisfying the undersized-target spacing exception.
    width: '12px',
    height: '12px',
    margin: '0 6px',
  }),
  arrow: (base: Record<string, unknown>) => ({
    ...base,
    color: 'var(--ink)',
  }),
};

export function useTourState() {
  const [hasCompletedTour, setHasCompletedTour] = useState(() => {
    if (typeof window === 'undefined') return true;
    try {
      return workspaceLocal.getItem(TOUR_STORAGE_KEY) === 'true';
    } catch {
      return true;
    }
  });

  const completeTour = useCallback(() => {
    try {
      workspaceLocal.setItem(TOUR_STORAGE_KEY, 'true');
    } catch {
      // best effort
    }
    setHasCompletedTour(true);
  }, []);

  const startTour = useCallback(() => {
    try {
      workspaceLocal.removeItem(TOUR_STORAGE_KEY);
    } catch {
      // best effort
    }
    setHasCompletedTour(false);
  }, []);

  return {
    showTour: !hasCompletedTour,
    startTour,
    completeTour,
    hasCompletedTour,
  };
}

export function OnboardingTour() {
  const { completeTour } = useTourState();
  const params = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    if (params.get('tour') === '1') router.replace('/tools', { scroll: false });
  }, [params, router]);
  const t = useTranslations('tour');
  const steps = TOUR_STEP_DEFS.map(({ selector, key }) => ({ selector, content: t(key) }));

  return (
    <TourProvider
      defaultOpen
      steps={steps}
      styles={tourStyles as StylesObj}
      beforeClose={completeTour}
      padding={{ mask: 8, popover: [16, 12] }}
      showBadge={true}
      showDots={true}
      showCloseButton={true}
      scrollSmooth
    >
      {null}
    </TourProvider>
  );
}
