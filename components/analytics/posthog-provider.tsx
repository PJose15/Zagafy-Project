'use client';

import { useEffect, useRef } from 'react';
import type { PostHog } from 'posthog-js';
import { isAnalyticsEnabled, setAnalyticsClient } from '@/lib/analytics';
import { useAnalyticsConsent } from '@/hooks/use-analytics-consent';

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  const client = useRef<PostHog | null>(null);
  const { consent, dnt } = useAnalyticsConsent();

  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    if (!key || dnt || consent !== 'granted') {
      setAnalyticsClient();
      client.current?.opt_out_capturing();
      return;
    }

    let cancelled = false;
    // Check again after loading. An author can revoke consent in another
    // tab while the script is downloading, or leave the page entirely.
    void import('posthog-js').then(({ default: sdk }) => {
      if (cancelled || !isAnalyticsEnabled()) return;
      if (!client.current) {
        sdk.init(key, {
          api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com',
          capture_pageview: true,
          capture_pageleave: true,
          autocapture: false,
          disable_session_recording: true,
          disable_surveys: true,
          persistence: 'localStorage+cookie',
          respect_dnt: true,
        });
        client.current = sdk;
      }
      if (sdk.has_opted_out_capturing()) sdk.opt_in_capturing();
      setAnalyticsClient(sdk);
    }).catch(() => {
      // An unavailable analytics service must not interrupt writing.
    });
    return () => { cancelled = true; setAnalyticsClient(); };
  }, [consent, dnt]);

  return <>{children}</>;
}
