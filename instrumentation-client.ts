// Keep the monitoring SDK out of the first page bundle. A blocked or
// unavailable telemetry service must never prevent the editor from opening.
let captureNavigation: ((href: string, navigationType: string) => void) | undefined;
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  void import('./lib/sentry-client').then(sdk => {
    captureNavigation = sdk.captureRouterTransitionStart;
  }).catch(() => {});
}

export function onRouterTransitionStart(href: string, navigationType: string) {
  captureNavigation?.(href.split(/[?#]/, 1)[0], navigationType);
}
