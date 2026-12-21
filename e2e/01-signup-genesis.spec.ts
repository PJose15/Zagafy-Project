import { test, expect } from '@playwright/test';
import { gotoApp } from './helpers/auth';

// Clerk-enabled runs use the dedicated test account. Keyless runs exercise
// the same post-registration path using a browser-local book.
test('guided setup reaches a first chapter that survives reload', async ({ page }) => {
  await gotoApp(page, '/?welcome=1');
  await page.getByRole('link', { name: 'Guided setup' }).click();
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await page.getByTestId('genesis-name-input').fill('The Lost Harbour');
  await next.click();
  await page.getByTestId('genesis-logline-input').fill('An island vanishes from the charts.');
  await next.click();
  await page.getByRole('button', { name: 'Fantasy', exact: true }).click();
  await next.click();
  await page.getByTestId('genesis-protag-name').fill('Mara');
  await next.click();
  await page.getByTestId('genesis-antag-name').fill('Elias');
  await next.click();
  await page.getByTestId('genesis-world-setting').fill('A harbour at low tide');
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'The Lost Harbour' })).toBeVisible();
  await page.getByRole('button', { name: 'Write the first chapter' }).click();

  const draft = page.locator('#draft-text');
  await expect(draft).toBeFocused();
  await page.keyboard.type('The map was blank.');
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('.paper footer')).toContainText('Saved');
  await page.reload();
  await expect(draft).toHaveText('The map was blank.');
  await page.locator('.ref-button').click();
  await page.getByRole('button', { name: 'Cast', exact: true }).click();
  await expect(page.locator('.references')).toContainText('Mara');
  await expect(page.locator('.references')).toContainText('Elias');
});
