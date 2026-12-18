import { test, expect } from '@playwright/test';
import { gotoApp } from './helpers/auth';
import path from 'node:path';

test('review, rename and save a text manuscript without uploading it for analysis', async ({ page }) => {
  let uploads = 0;
  await page.route('**/api/ingest', route => { uploads++; return route.abort(); });
  await gotoApp(page, '/import');
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Browse Files' }).click();
  await (await picker).setFiles(path.join(__dirname, 'fixtures', 'test-manuscript.txt'));
  await page.getByRole('button', { name: 'Review on this device' }).click();
  await expect(page.getByLabel('Title for section 2')).toHaveValue('Chapter 2: The Discovery');
  await page.getByLabel('Title for section 1').fill('The Attic');
  await page.getByLabel('Include section 2').uncheck();
  await page.getByRole('button', { name: 'Add 1 chapter' }).click();
  await page.getByRole('link', { name: 'Open imported chapter' }).click();
  await expect(page.locator('#draft-text')).toContainText('Elena first discovered the letter');
  await page.reload();
  await expect(page.getByLabel('Chapter title')).toHaveValue('The Attic');
  await expect(page.getByLabel('Chapters', { exact: true }).locator('option')).toHaveCount(1);
  await expect(page.locator('#draft-text')).toContainText('grandmother');
  expect(uploads).toBe(0);
});
