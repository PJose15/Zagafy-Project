import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { gotoApp } from './helpers/auth';

async function book(page: Page, empty = false) {
  await page.addInitScript(blank => {
    if (localStorage.getItem('pressStarted')) return;
    localStorage.setItem('pressStarted', '1');
    localStorage.setItem('zagafy_state', JSON.stringify({
      title: 'Working title', author_email: 'private@example.com', author_address: 'Private Road',
      chapters: [
        { id: 'first', title: 'The crossing', content: 'The bell rang.', summary: 'Secret summary' },
        { id: 'other', title: 'Low water', content: blank ? '' : 'TODO. Cut this chapter.', summary: '' },
        { id: 'old', title: 'Discarded', content: 'Retired draft', canonStatus: 'discarded', summary: '' },
      ],
    }));
  }, empty);
  await gotoApp(page, '/publishing');
  await expect(page.locator('.proof article')).toContainText('The bell rang.', { timeout: 20000 });
  return (name: string) => page.getByRole('button', { name, exact: true }).click();
}

test('edition settings persist while the working title and chapter text stay intact', async ({ page }) => {
  const click = await book(page);
  await click('Roman');
  await expect(page.locator('.proof-kicker')).toHaveText('I');
  await page.getByLabel('Trim size').selectOption('pocket');
  await click('Pages');
  await page.getByLabel('Book title').fill('The Salt Archive');
  await page.getByLabel('Author or pen name').fill('Elena Vale');
  await page.locator('summary').filter({ hasText: 'Front matter' }).click();
  await page.getByLabel('Dedication').fill('For the keepers.');
  await expect(page.locator('.proof article')).toHaveText('For the keepers.');
  await expect(page.locator('.press .save-mark')).toContainText('Saved on this device');
  await page.reload();
  await expect(page.getByLabel('Trim size')).toHaveValue('pocket', { timeout: 20000 });
  await click('Pages');
  await expect(page.getByLabel('Book title')).toHaveValue('The Salt Archive');
  await expect(page.getByLabel('Author or pen name')).toHaveValue('Elena Vale');
  await page.getByLabel('Preview section').selectOption('dedication');
  await expect(page.locator('.proof article')).toHaveText('For the keepers.');
  await expect(page.locator('.workspace-header')).toContainText('Working title');
  await page.goto('/write?chapter=first');
  await expect(page.locator('#draft-text')).toHaveText('The bell rang.', { timeout: 20000 });
});

test('the review blocks an empty chapter, then allows a selected book and handles export failures', async ({ page }) => {
  const click = await book(page, true);
  await click('Review & export');
  await expect(page.getByRole('link', { name: /Empty chapter/ })).toHaveAttribute('href', '/write?chapter=other');
  const download = page.getByRole('button', { name: 'Download PDF' });
  await expect(download).toBeDisabled();
  await click('Pages');
  await page.locator('.press-details').first().locator('summary').click();
  await page.getByLabel('Low water').uncheck();
  await click('Review');
  await expect(download).toBeEnabled();
  await page.route('**/api/export/pdf', route => route.fulfill({ status: 429 }));
  await download.click();
  await expect(page.locator('.press [role=alert]')).toContainText('Export limit reached');
  await expect(download).toBeEnabled();
  await click('Pitch & submit');
  await click('Submission manuscript');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('real PDF, Word and EPUB downloads omit discarded or excluded prose and private metadata', async ({ page }) => {
  const click = await book(page);
  await click('Review');
  await expect(page.getByRole('link', { name: /Possible draft note/ })).toBeVisible();
  await click('Pages');
  await page.locator('.press-details').first().locator('summary').click();
  await page.getByLabel('Low water').uncheck();
  await click('Review');
  await page.getByLabel(/File name/).fill('Marea alta');
  for (const [type, label] of [['pdf', 'Print PDF'], ['docx', 'Word'], ['epub', 'EPUB']]) {
    await click(label);
    const [download, request] = await Promise.all([
      page.waitForEvent('download', { timeout: 30000 }),
      page.waitForRequest(req => req.url().endsWith('/api/export/' + type)),
      click('Download ' + type.toUpperCase()),
    ]);
    expect(request.postData()).not.toMatch(/private@example|Private Road|Secret summary|Retired draft|Cut this chapter/);
    expect(download.suggestedFilename()).toBe('Marea_alta.' + type);
    const bytes = await readFile(await download.path());
    if (type === 'pdf') expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    else {
      const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
      const name = type === 'docx' ? 'word/document.xml' : 'EPUB/ch1.xhtml';
      expect(await zip.file(name)!.async('text')).toContain('The bell rang.');
    }
  }
});
