import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { gotoApp } from './helpers/auth';

test('an offline edit survives loss of the original browser through a JSON backup', async ({ browser, baseURL }) => {
  test.skip(Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY), 'Local disaster drill requires two empty, keyless browser profiles');
  const title = 'The light returned';
  const prose = 'La luz volvió al muelle. El mar seguía allí.';
  const source = await browser.newContext({ baseURL });
  let buffer: Buffer;
  try {
    const page = await source.newPage();
    await gotoApp(page);
    await page.getByLabel('Book title').fill(title);
    await page.getByRole('button', { name: 'Blank page' }).click();
    const draft = page.locator('#draft-text');
    await expect(draft).toBeFocused({ timeout: 20_000 });
    await source.setOffline(true);
    await page.keyboard.insertText(prose);
    await page.getByRole('button', { name: 'Save now', exact: true }).click();
    await expect(page.locator('.paper .save-mark')).toContainText('Saved on this device · Offline');
    await source.setOffline(false);
    await page.goto('/settings');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export JSON' }).click();
    buffer = await readFile(await (await download).path());
  } finally {
    await source.close();
  }
  const target = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    const page = await target.newPage();
    await gotoApp(page, '/settings');
    await expect(page.locator('.workspace-header')).not.toContainText(title);
    await page.locator('input[type=file][accept=".json"]').setInputFiles({ name: 'rescue.json', mimeType: 'application/json', buffer });
    await page.getByRole('alertdialog').getByRole('button', { name: 'Replace Data' }).tap();
    await expect(page.locator('.workspace-header')).toContainText(title);
    await page.goto('/write');
    await verifyDraft(page, prose);
    await page.reload();
    await verifyDraft(page, prose);
  } finally {
    await target.close();
  }
});

async function verifyDraft(page: Page, text: string) {
  await expect(page.locator('#draft-text')).toContainText(text);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
}
