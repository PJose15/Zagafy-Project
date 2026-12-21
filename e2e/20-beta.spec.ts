import { expect, test, type Page } from '@playwright/test';
import { gotoApp } from './helpers/auth';

async function command(page: Page, term: string, id: string) {
  await page.keyboard.press('ControlOrMeta+k');
  const search = page.locator('.workspace-search [role="combobox"]');
  await search.fill(term);
  await expect(search).toHaveAttribute('aria-activedescendant', 'action-' + id);
  await search.press('Enter');
}

test('title, preferences and quick commands keep the author at the same word and chapter', async ({ page }) => {
  await gotoApp(page, '/?welcome=1');
  await expect(page.locator('.folio-hero')).toContainText('saves automatically');
  await page.getByLabel('Book title').fill('The Quiet Atlas');
  await page.getByLabel('Book title').press('Enter');
  const draft = page.locator('#draft-text');
  await expect(draft).toBeFocused();
  const chapter = new URL(page.url()).searchParams.get('chapter');
  expect(chapter).toBeTruthy();
  await page.getByLabel('Chapter title').fill('The library');
  await page.getByLabel('Chapter title').press('Enter');
  await expect(draft).toBeFocused();
  await page.keyboard.type('The door.');
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: 'Writing preferences' }).click();
  const panel = page.locator('dialog.type-panel');
  await expect(panel).toBeVisible();
  await panel.locator('select').selectOption('georgia');
  await page.keyboard.press('Escape');
  await expect(draft).toBeFocused();
  await page.keyboard.type(' opened');
  await expect(draft).toHaveText('The door opened.');
  await command(page, 'font', 'type');
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Close preferences' }).click();
  await expect(draft).toBeFocused();
  await page.keyboard.type(' slowly');
  await expect(draft).toHaveText('The door opened slowly.');
  await command(page, 'distraction free', 'focus');
  await expect(page.locator('.writing')).toHaveAttribute('data-focus', 'true');
  await expect(draft).toBeFocused();
  expect(new URL(page.url()).searchParams.get('chapter')).toEqual(chapter);
  await expect(page).not.toHaveURL(/action=/);
  await expect(page.locator('.paper .save-mark')).toContainText('Saved');
  await page.reload();
  await expect(draft).toHaveText('The door opened slowly.');
  await expect(page.locator('.writing')).not.toHaveAttribute('data-focus', 'true');
  await expect(page.getByLabel('Chapter title')).toHaveValue('The library');
});

test('authors can browse without a keyboard and find tasks in their own words', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoApp(page, '/tools');
  const search = page.getByLabel('Search all tools');
  await expect(search).toBeVisible();
  await expect(search).not.toBeFocused();
  await expect(page.locator('.quick-tools a[href="/genesis"]')).toBeVisible();
  for (const [query, href] of Object.entries({
    'export': '/publishing?action=review', 'pdf': '/publishing?action=review',
    'backup': '/settings#backup-file', 'restore': '/settings#restore-file',
    'font': '/write?action=type', 'dark mode': '/settings#workspace',
    'focus': '/write?action=focus', 'find & replace': '/manuscript?action=find-replace',
    'reorder': '/manuscript', 'word count': '/manuscript', 'goals': '/writing-map#goals',
    'offline': '/versions?action=offline', 'help': '/tools?tour=1',
  })) {
    await search.fill(query);
    await expect(page.locator('.tools-page a').first(), query).toHaveAttribute('href', href);
  }
  await search.fill('no such tool');
  await page.getByRole('button', { name: 'Show all tools' }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await search.fill('offline');
  await search.press('Enter');
  await expect(page.locator('#notebook[open] summary')).toBeInViewport();
  await expect(page.locator('#notebook a[href="/write"]')).toBeVisible();
});

test('Spanish task search accepts missing accents and remembers a request on an empty book', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 650 });
  await page.addInitScript(() => {
    localStorage.setItem('zagafy_profile', JSON.stringify({ preferences: { uiLocale: 'es' } }));
  });
  await gotoApp(page, '/tools');
  const search = page.locator('.tool-search input');
  await search.fill('sin conexion');
  await expect(page.locator('.tools-page a').first()).toHaveAttribute('href', '/versions?action=offline');
  await search.fill('tipografia');
  await search.press('Enter');
  await expect(page.locator('.folio-hero')).toContainText('espaciado');
  await page.locator('.new-title').press('Enter');
  await expect(page.locator('dialog.type-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#draft-text')).toBeFocused();
  await expect(page).toHaveURL(/\/write\?chapter=/);
  await command(page, 'modo oscuro', 'appearance');
  await expect(page.locator('#workspace')).toBeInViewport();
});

test('rapid paragraph entry and a font change leave every line intact', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 820, height: 1024 });
  await gotoApp(page, '/?welcome=1');
  await page.getByLabel('Book title').press('Enter');
  const draft = page.locator('#draft-text');
  await expect(draft).toBeFocused();
  // Exercise consecutive editor commits beyond React's nested update limit.
  const lines = Array.from({ length: 60 }, (_, i) => 'Letter ' + (i + 1) + ' reached her at the library.');
  for (const line of lines) {
    await page.keyboard.insertText(line);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.insertText('The door.');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.paper .save-mark')).toContainText('Saved');
  // Test Control explicitly even on a Mac, where the editor also handles it.
  await page.keyboard.press('Control+k');
  const search = page.locator('.workspace-search [role="combobox"]');
  await search.fill('font');
  await search.press('Enter');
  const panel = page.locator('dialog.type-panel[open]');
  await panel.locator('input[type=range]').first().press('End');
  await panel.getByRole('button', { name: 'Close preferences' }).click();
  await expect(draft).toBeFocused();
  await page.keyboard.type(' opened');
  await expect(draft.locator('p')).toHaveText([...lines, 'The door opened.']);
  await expect(page.locator('.paper .save-mark')).toContainText('Saved');
  await page.reload();
  await expect(draft.locator('p')).toHaveText([...lines, 'The door opened.']);
  expect(errors).toEqual([]);
});
