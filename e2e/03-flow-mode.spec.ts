import { test, expect } from '@playwright/test';
import { gotoApp } from './helpers/auth';

test('a Flow session keeps the whole draft on exit and reload', async ({ page }) => {
  await gotoApp(page);
  await page.getByLabel('Book title').fill('The Tide');
  await page.getByRole('button', { name: 'Blank page' }).click();
  await expect(page.locator('#draft-text')).toBeFocused({ timeout: 25_000 });
  await page.keyboard.insertText('The tide rose.');
  await page.locator('.flow-link:visible').first().click();
  const flow = page.locator('.flow-text');
  await expect(flow).toHaveValue('The tide rose.');
  await flow.press('End');
  await page.keyboard.insertText(' We waited.');
  await page.getByRole('button', { name: 'Exit Flow' }).click();
  await page.getByRole('button', { name: 'Close ritual' }).click();
  await expect(page.locator('#draft-text')).toHaveText('The tide rose. We waited.');
  await expect(page.locator('.paper .save-mark')).toContainText('Saved');
  await page.reload();
  await expect(page.locator('#draft-text')).toHaveText('The tide rose. We waited.');
});
