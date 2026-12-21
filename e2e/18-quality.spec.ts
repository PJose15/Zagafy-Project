import { test, expect, type Page } from '@playwright/test';
import { gotoApp } from './helpers/auth';

const title = 'El último guardián del faro en la isla al otro lado de la tormenta';
async function openBook(page: Page, path: string, spanish = false) {
  await page.addInitScript(({ title, spanish }) => {
    if (localStorage.getItem('quality-book')) return;
    localStorage.setItem('quality-book', '1');
    localStorage.setItem('zagafy_workspace', JSON.stringify({ light: 'night' }));
    if (spanish) localStorage.setItem('zagafy_profile', JSON.stringify({ preferences: { uiLocale: 'es' } }));
    localStorage.setItem('zagafy_state', JSON.stringify({
      title: 'A lighthouse at dusk',
      chapters: [
        { id: 'one', title, content: 'At dusk, the lighthouse came alive. '.repeat(130), summary: '' },
        { id: 'two', title: 'Harbour', content: 'A bell rang.', summary: '' },
      ],
      characters: [
        { id: 'm', name: 'María de la Torre', role: 'Keeper', description: '' },
        { id: 'j', name: 'June', role: 'Visitor', description: '' },
      ],
      active_conflicts: [{ id: 'c', title: 'The letter', status: 'active', description: 'A secret.' }],
    }));
  }, { title, spanish });
  await gotoApp(page, path);
  await expect(page.locator('.workspace-header')).toContainText('A lighthouse at dusk');
}

async function catalog(page: Page) {
  await page.keyboard.press('ControlOrMeta+k');
  const input = page.locator('.workspace-search input');
  await expect(input).toBeFocused();
  return input;
}

async function fits(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
}

test('a cancelled addition cannot delete an existing chapter or conflict', async ({ page }) => {
  await openBook(page, '/manuscript');
  const add = page.getByRole('button', { name: 'New Chapter', exact: true });
  await add.click();
  await expect(add).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Edit Harbour' })).toBeDisabled();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.reload();
  await expect(page.locator('h2 a[href^="/write"]')).toHaveCount(2);
  await page.goto('/conflicts');
  const conflict = page.getByRole('button', { name: 'Add Conflict', exact: true });
  await conflict.click();
  await expect(conflict).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Edit The letter' })).toBeDisabled();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'The letter' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'New Conflict' })).toHaveCount(0);
});

test('catalog commands work in place, protect an unsaved form and never repeat on reload', async ({ page }) => {
  await openBook(page, '/manuscript');
  await expect(page.getByRole('button', { name: 'Edit Harbour' })).toBeVisible();
  const search = await catalog(page);
  await search.fill('new chapter');
  await search.press('Enter');
  const name = page.getByPlaceholder('Chapter Title', { exact: true });
  await name.fill('The last crossing');
  await (await catalog(page)).fill('settings');
  page.once('dialog', dialog => dialog.dismiss());
  await page.locator('#page-settings').click();
  await expect(name).toHaveValue('The last crossing');
  await search.press('Escape');
  await search.press('Escape');
  await page.getByRole('button', { name: 'Save Chapter' }).click();
  await expect(name).toBeHidden();
  await page.reload();
  await expect(page.locator('h2 a[href^="/write"]')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'The last crossing' })).toBeVisible();
  await expect(name).toHaveCount(0);
  await (await catalog(page)).fill('find & replace');
  await search.press('Enter');
  await expect(page.getByLabel('Find query')).toBeVisible();
});

test('catalog keeps the keyboard selection visible, restores focus and ignores accents', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openBook(page, '/tools', true);
  await expect(page).toHaveTitle('Todas las herramientas · Zagafy');
  await page.evaluate(() => { document.title = 'Zagafy'; });
  await expect(page).toHaveTitle('Todas las herramientas · Zagafy');
  const opener = page.locator('.workspace-header button');
  await opener.press('Enter');
  const search = page.locator('.workspace-search input');
  await expect(search).toBeFocused();
  for (let i = 0; i < 13; i++) await search.press('ArrowDown');
  await expect.poll(() => page.locator('#catalog-results').evaluate(list => {
    const selected = list.querySelector('[aria-selected=true]')!.getBoundingClientRect();
    const box = list.getBoundingClientRect();
    return selected.bottom <= box.bottom + 1 && selected.top >= box.top - 1;
  })).toBe(true);
  await search.fill('ultimo guardian');
  await expect(page.locator('#chapter-one')).toBeVisible();
  await search.press('Escape');
  await expect(search).toHaveValue('');
  await search.press('Escape');
  await expect(opener).toBeFocused();
});

test('phone chapter controls, forms and all three reader modes fit a long Spanish chapter', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await openBook(page, '/manuscript', true);
  await fits(page);
  await page.locator('.chapter-actions button').last().click();
  await expect(page.locator('.record-actions select')).toHaveAccessibleName(/.+/);
  await fits(page);
  await page.locator('.record-actions button').first().click();
  for (const path of ['/timeline', '/conflicts']) {
    await page.goto(path);
    await page.locator('main header .brass-sweep').first().click();
    await expect(page.locator('.record-actions select')).toHaveAccessibleName(/.+/);
    await fits(page);
    await page.locator('.record-actions button').first().click();
  }
  await page.goto('/reader');
  await expect(page.getByTestId('print-book-view')).toBeVisible();
  await fits(page);
  await page.getByRole('button', { name: 'Kindle', exact: true }).click();
  const ebook = page.getByTestId('kindle-view');
  await expect(ebook).toHaveAttribute('data-theme', 'folio');
  await ebook.getByRole('button', { name: 'Tema Sepia' }).click();
  await expect(ebook).toHaveAttribute('data-theme', 'sepia');
  await ebook.getByRole('slider').fill('23');
  await ebook.getByRole('combobox').selectOption('loose');
  await page.reload();
  await page.getByRole('button', { name: 'Kindle', exact: true }).click();
  await expect(ebook).toHaveAttribute('data-theme', 'sepia');
  await expect(ebook.getByRole('slider')).toHaveValue('23');
  await expect(ebook.getByRole('combobox')).toHaveValue('loose');
  await ebook.getByRole('button', { name: 'Tema Folio' }).click();
  await expect(ebook).toHaveAttribute('data-theme', 'folio');
  await fits(page);
  await page.getByRole('button', { name: 'Audiolibro', exact: true }).click();
  await expect(page.getByTestId('audiobook-view').or(page.getByTestId('audiobook-unsupported'))).toBeVisible();
  await fits(page);
});

test('reader returns to the beginning on each page turn and chapter change', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await openBook(page, '/reader');
  const paper = page.locator('.reader-paper');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('button', { name: 'Previous page' })).toBeEnabled();
  await expect.poll(() => paper.evaluate(el => el.getBoundingClientRect().top)).toBeLessThan(100);
  await page.getByRole('button', { name: 'Next chapter' }).click();
  await expect(paper.getByRole('heading')).toHaveText('Harbour');
  await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Next chapter' })).toBeDisabled();
  await expect(page.locator('.reader-controls')).toBeInViewport();
});

test('unsent messages cannot silently move to another character', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await openBook(page, '/character-chat');
  const character = page.locator('#character-chat-select');
  await character.selectOption('m');
  const composer = page.locator('main textarea');
  await composer.fill('What do you remember about the lighthouse?');
  page.once('dialog', dialog => dialog.dismiss());
  await character.selectOption('j');
  await expect(character).toHaveValue('m');
  await expect(composer).toHaveValue(/lighthouse/);
  page.once('dialog', dialog => dialog.accept());
  await character.selectOption('j');
  await expect(character).toHaveValue('j');
  await expect(composer).toHaveValue('');
  await fits(page);
});

test('setup keeps the typed title when an author cancels leaving for import or the desk', async ({ page }) => {
  await gotoApp(page, '/genesis');
  const field = page.getByTestId('genesis-name-input');
  await field.fill('A house by the sea');
  for (const name of [/Import it instead/, 'Exit Genesis']) {
    page.once('dialog', dialog => dialog.dismiss());
    await page.getByRole('button', { name }).click();
    await expect(field).toHaveValue('A house by the sea');
  }
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: /Import it instead/ }).click();
  await expect(page).toHaveURL(/\/import$/);
});

test('all four character tabs can be reached on a phone and keep changes across tabs', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await openBook(page, '/characters');
  await page.locator('main header .brass-sweep').first().click();
  const form = page.locator('.character-form');
  const name = form.locator('input').first();
  await name.fill('The Harbour Master');
  const tabs = form.getByRole('tab');
  await expect(tabs).toHaveCount(4);
  for (const index of [1, 2, 3, 0]) {
    await form.getByRole('tab', { selected: true }).press('ArrowRight');
    await expect(tabs.nth(index)).toHaveAttribute('aria-selected', 'true');
    await expect(tabs.nth(index)).toBeFocused();
    await fits(page);
  }
  await expect(name).toHaveValue('The Harbour Master');
  await form.getByRole('button', { name: /Save/ }).click();
  await expect(form).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'The Harbour Master' })).toBeVisible();
});

test('a rejected chapter save keeps the typed title available for retry', async ({ page }) => {
  await openBook(page, '/manuscript');
  await page.getByRole('button', { name: 'Edit Harbour' }).click();
  const name = page.getByPlaceholder('Chapter Title', { exact: true });
  await name.fill('Harbour in winter');
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'chapters') {
        IDBObjectStore.prototype.put = put;
        throw new DOMException('Storage is full', 'QuotaExceededError');
      }
      return put.apply(this, args);
    };
  });
  const save = page.getByRole('button', { name: 'Save Chapter' });
  await save.click();
  await expect(page.getByText(/Keep this page open and try again/).first()).toBeVisible();
  await expect(name).toHaveValue('Harbour in winter');
  await save.click();
  await expect(name).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Edit Harbour in winter' })).toBeVisible();
});

test('saved events and conflicts survive immediate reload on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 690 });
  await openBook(page, '/timeline');
  for (const [path, selector, title] of [
    ['/timeline', 'textarea', 'Mara discovers the missing page.'],
    ['/conflicts', 'input', 'The warning from the lighthouse'],
  ]) {
    if (path !== '/timeline') await page.goto(path);
    await page.locator('main header .brass-sweep').first().click();
    await page.locator('main [aria-busy=false]').filter({ has: page.locator('.record-actions') })
      .last().locator(selector).first().fill(title);
    const actions = page.locator('.record-actions');
    await actions.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(actions).toBeHidden();
    await page.reload();
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
    await fits(page);
  }
});
