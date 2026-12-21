import { test, expect } from '@playwright/test';
import { gotoApp } from './helpers/auth';

/**
 * Task 6.6 — ME-02: Visual Regression Tests
 *
 * Uses Playwright's built-in toHaveScreenshot() on key pages.
 * Tolerance configured in playwright.config.ts.
 *
 * Baselines live in e2e/visual-regression.spec.ts-snapshots/ and are
 * platform-specific — CI needs linux-generated baselines, produced by the
 * .github/workflows/visual-baselines.yml workflow (see docs/E2E.md).
 *
 * Visit each page directly and pin the appearance for reproducible captures.
 *
 * Flake hardening: every screenshot disables animations and hides the caret;
 * navigation waits for networkidle. Captures render from stored story data, not
 * wall-clock time.
 */

const SCREENSHOT_OPTIONS = {
  fullPage: true,
  animations: 'disabled',
  caret: 'hide',
} as const;

test.describe('Visual regression', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('zagafy_workspace', JSON.stringify({ light: 'day' }));
    });
  });

  test('first visit to the writing desk', async ({ page }) => {
    await gotoApp(page, '/');
    await expect(page.getByRole('button', { name: 'Blank page' })).toBeVisible();
    await expect(page).toHaveScreenshot('writing-desk.png', SCREENSHOT_OPTIONS);
  });

  test('genesis (first-run) page', async ({ page }) => {
    await gotoApp(page, '/genesis');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveScreenshot('genesis.png', SCREENSHOT_OPTIONS);
  });

  test('manuscript page', async ({ page }) => {
    await gotoApp(page, '/manuscript');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveScreenshot('manuscript.png', SCREENSHOT_OPTIONS);
  });

  test('flow mode page', async ({ page }) => {
    await gotoApp(page, '/flow');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveScreenshot('flow-mode.png', SCREENSHOT_OPTIONS);
  });

  test('settings page', async ({ page }) => {
    await gotoApp(page, '/settings');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveScreenshot('settings.png', SCREENSHOT_OPTIONS);
  });
});
