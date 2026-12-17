import { expect, test } from '@playwright/test';
import { gotoApp } from './helpers/auth';

test('a draft, its note and bookmark survive Library, reload and explicit Desk navigation', async ({ page }) => {
  await gotoApp(page, '/');
  await page.getByLabel('Book title').fill('Northbound');
  await page.getByRole('button', { name: 'Blank page' }).click();
  const draft = page.locator('#draft-text');
  await draft.pressSequentially('The crossing was quiet.');
  await page.locator('.ref-button').click();
  await page.getByLabel('Chapter notes').fill('Check the tide.');
  await page.locator('.references .f-button').click();
  await page.locator('.draft-bar').getByRole('button', { name: 'Add chapter' }).click();
  await expect(page.getByLabel('Chapter title')).toHaveValue('Chapter 2');
  await draft.pressSequentially('The return was not.');
  await page.locator('.draft-bar select').selectOption({ index: 0 });
  await expect(draft).toHaveText('The crossing was quiet.');
  // Place the caret inside the first paragraph without platform-specific End shortcuts.
  await draft.locator('p span').first().evaluate(span => {
    window.getSelection()?.collapse(span.firstChild, 12);
  });
  const offset = () => page.evaluate(() => getSelection()?.focusOffset);
  await expect.poll(offset).toBe(12);
  await page.locator('.workspace-header a[href="/projects"]').click();
  const book = page.locator('.library-card').filter({ hasText: 'Northbound' });
  await book.getByRole('button', { name: /Continue/ }).click();
  await expect(page.getByLabel('Chapter title')).toHaveValue('Chapter 1');
  await expect.poll(offset).toBe(12);
  await page.locator('.ref-button').click();
  await expect(page.getByLabel('Chapter notes')).toHaveValue('Check the tide.');

  await page.goto('/settings');
  await page.getByLabel('Open Zagafy to').selectOption('bookmark');
  await page.getByLabel('Appearance', { exact: false }).first().selectOption('night');
  await page.goto('/');
  await expect(page).toHaveURL(/\/write/);
  await expect(page.locator('body')).toHaveAttribute('data-folio', 'night');
  await expect(draft).toHaveText('The crossing was quiet.');
  await page.locator('.wordmark').click();
  await expect(page.locator('.folio-hero h2')).toHaveText('Chapter 1');
});
