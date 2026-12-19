'use client';

import { useSyncExternalStore } from 'react';
import { onFlagChange } from '@/lib/analytics';
import { getFeatureFlag, FLAG_DEFAULTS, type FlagKey } from '@/lib/flags';

/**
 * Phase 5.9 — client-side feature flag hook.
 *
 * Reads the flag value from posthog-js. Falls back to the default when
 * PostHog is not loaded. Re-evaluates when PostHog flags are refreshed.
 */

export function useFeatureFlag(flag: FlagKey): boolean {
  return useSyncExternalStore(
    onFlagChange,
    () => getFeatureFlag(flag),
    () => FLAG_DEFAULTS[flag],
  );
}
