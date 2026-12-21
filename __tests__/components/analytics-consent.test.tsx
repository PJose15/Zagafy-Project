import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PostHogProvider } from '@/components/analytics/posthog-provider';
import { ConsentBanner } from '@/components/analytics/consent-banner';
import { useAnalyticsConsent } from '@/hooks/use-analytics-consent';
import { isAnalyticsEnabled, trackEvent, writeConsent } from '@/lib/analytics';

const sdk = vi.hoisted(() => ({
  __loaded: true, init: vi.fn(), opt_out_capturing: vi.fn(), has_opted_out_capturing: vi.fn(),
  opt_in_capturing: vi.fn(), capture: vi.fn(), onFeatureFlags: vi.fn(),
}));
vi.mock('posthog-js', () => ({ default: sdk }));

function Settings() {
  const { setConsent } = useAnalyticsConsent();
  return <button onClick={() => setConsent('denied')}>Disable</button>;
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'test');
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('activates only on consent, then stops immediately with the editor still mounted', async () => {
  render(<PostHogProvider><ConsentBanner/><Settings/><textarea aria-label="Draft"/></PostHogProvider>);
  expect(sdk.init).not.toHaveBeenCalled();
  const draft = screen.getByLabelText('Draft');
  fireEvent.change(draft, { target: { value: 'Unsaved line' } });
  fireEvent.click(screen.getByText('Accept'));
  await waitFor(() => expect(sdk.init).toHaveBeenCalledWith('test', expect.objectContaining({
    autocapture: false, disable_session_recording: true,
  })));
  trackEvent('export');
  expect(sdk.capture).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Disable'));
  expect(sdk.opt_out_capturing).toHaveBeenCalled();
  trackEvent('export');
  expect(sdk.capture).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Draft')).toBe(draft);
  expect((draft as HTMLTextAreaElement).value).toBe('Unsaved line');
});

it('disables tracking for the session when a prior grant cannot be overwritten', () => {
  expect(writeConsent('granted')).toBe(true);
  expect(isAnalyticsEnabled()).toBe(true);
  vi.stubGlobal('localStorage', {
    getItem: localStorage.getItem.bind(localStorage),
    setItem: () => { throw new Error('blocked'); },
  });
  expect(writeConsent('denied')).toBe(false);
  expect(isAnalyticsEnabled()).toBe(false);
  vi.unstubAllGlobals();
  expect(writeConsent('denied')).toBe(true);
});

it('does not activate with blocked storage', () => {
  expect(writeConsent('granted')).toBe(true);
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); } });
  expect(isAnalyticsEnabled()).toBe(false);
});
