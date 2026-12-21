import { test, expect } from '@playwright/test';
import { gotoApp } from './helpers/auth';
import AxeBuilder from '@axe-core/playwright';

test.describe('Accessibility (WCAG 2.2 AA)', () => {
  for (const path of ['/', '/genesis', '/settings', '/manuscript', '/flow', '/canon', '/story-brain', '/import', '/write', '/welcome']) {
    test(`${path} has no serious or critical accessibility violations`, async ({ page }) => {
      if (path === '/welcome') await page.goto(path);
      else await gotoApp(page, path);
      await expect(page).toHaveURL(path);
      await expect(page.locator('#main-content')).toBeVisible();
      await page.waitForLoadState('networkidle');
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const failures = violations.filter(v => v.impact === 'critical' || v.impact === 'serious')
        .map(v => ({ rule: v.id, targets: v.nodes.map(n => n.target) }));
      expect(failures).toEqual([]);
    });
  }
});
