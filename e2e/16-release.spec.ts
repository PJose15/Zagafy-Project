import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { gotoApp } from './helpers/auth';

async function restore(page: Page, book: object) {
  await page.locator('input[type=file][accept=".json"]').setInputFiles({
    name: 'book.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(book)),
  });
  await page.getByRole('alertdialog').getByRole('button', { name: 'Replace Data' }).click();
  await expect(page.locator('.workspace-header')).toContainText((book as { title: string }).title);
}

test('restoring an older backup cannot retain another book’s contact details or notes', async ({ page }) => {
  await gotoApp(page, '/settings');
  await restore(page, { title: 'First book', author_email: 'writer@example.test', synopsis: 'Private synopsis',
    characters: [], chapters: [], locations: [{ id: 'harbor', name: 'The harbor' }] });
  await restore(page, { title: 'Second book', genre: 'Mystery', characters: [],
    chapters: [{ id: 'one', title: 'The bell', summary: '', content: 'It rang twice.' }] });
  await page.reload();
  await expect(page.locator('.workspace-header')).toContainText('Second book');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const book = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(book).toMatchObject({ title: 'Second book', genre: ['Mystery'], author_email: '', synopsis: '', locations: [] });
  expect(book.chapters[0].content).toBe('It rang twice.');
});

test('keyboard access to the character dossier and Story Brain works on a phone', async ({ page }) => {
  await gotoApp(page, '/settings');
  await restore(page, { title: 'Island', characters: [{ id: 'mara', name: 'Mara Vale', role: 'Keeper', description: 'Keeps the light.' }],
    chapters: [{ id: 'one', title: 'The light', content: 'Mara Vale kept the lamp lit.', summary: '' }] });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/characters');
  const dossier = page.getByRole('button', { name: 'Mara Vale', exact: true });
  await dossier.press('Enter');
  await expect(dossier).toHaveAttribute('aria-expanded', 'true');
  await dossier.press('Space');
  await expect(dossier).toHaveAttribute('aria-expanded', 'false');
  await page.goto('/story-brain');
  const entry = page.getByRole('button', { name: 'Mara Vale', exact: true });
  await expect(entry).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await entry.press('Enter');
  await expect(page.getByRole('heading', { name: 'Mara Vale', exact: true })).toBeVisible();
  const tabs = page.getByRole('tab');
  await tabs.first().press('ArrowRight');
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
});

test('the Tools tour opens on request, replays and honors the Settings link', async ({ page }) => {
  await gotoApp(page, '/tools');
  const first = page.getByText('Your manuscript lives here.', { exact: false });
  const tour = page.getByRole('button', { name: 'Take a tour' });
  await expect(tour).toBeVisible();
  await expect(first).toHaveCount(0);
  await page.getByRole('searchbox').fill('canon');
  for (let attempt = 0; attempt < 2; attempt++) {
    await tour.click();
    await expect(first).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press('Escape');
    await expect(first).toBeHidden();
  }
  await page.goto('/tools?tour=1');
  await expect(first).toBeVisible();
  await expect(page).toHaveURL('/tools');
});
