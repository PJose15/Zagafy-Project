import { expect, test, type Page } from '@playwright/test';
import { gotoApp } from './helpers/auth';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

async function start(page: Page) {
  await gotoApp(page);
  await page.getByLabel('Book title').fill('The Bell');
  await page.getByRole('button', { name: 'Blank page' }).tap();
  const draft = page.locator('#draft-text');
  await expect(draft).toBeFocused({ timeout: 20_000 });
  return draft;
}

// Chromium automation does not bring up an OS keyboard. Exercise a viewport
// that both pans and shrinks while leaving the layout viewport unchanged.
async function viewport(page: Page, height: number, top = 0) {
  await page.evaluate(({ height, top }) => {
    const view = window.visualViewport!;
    Object.defineProperties(view, {
      height: { configurable: true, value: height },
      offsetTop: { configurable: true, value: top },
    });
    view.dispatchEvent(new Event('resize'));
  }, { height, top });
}

test('touch formatting and Focus preserve the draft, undo history and selection', async ({ page }) => {
  const draft = await start(page);
  const strip = page.locator('.format-strip');
  await page.keyboard.insertText('Salt water.');
  await draft.locator('p span').first().evaluate(span => {
    window.getSelection()!.setBaseAndExtent(span.firstChild!, 0, span.firstChild!, 4);
  });
  await strip.getByRole('button', { name: 'Bold', exact: true }).tap();
  await expect(draft.locator('strong')).toHaveText('Salt');
  await page.locator('.focus-trigger').tap();
  await expect(strip).toBeHidden();
  await expect(page.locator('.folio-bottom')).toBeHidden();
  await expect(draft).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe('Salt');
  await page.locator('.focus-trigger').tap();
  await strip.getByRole('button', { name: 'Undo', exact: true }).tap();
  await expect(draft.locator('strong')).toHaveCount(0);
  await expect(draft).toHaveText('Salt water.');
  await strip.locator('.format-page').tap();
  await expect(strip.locator('.format-page')).toHaveAccessibleName('First formatting options');
  await strip.locator('.format-page').tap();
  await expect(strip.locator('.format-page')).toHaveAccessibleName('More formatting options');
  const targets = page.locator('.draft-bar button:visible,.format-strip button:visible,.folio-bottom > *');
  expect(await targets.evaluateAll(nodes => nodes.every(node => {
    const rect = node.getBoundingClientRect();
    return rect.width >= 44 && rect.height >= 44;
  }))).toBe(true);
});

test('a reference can cross the phone and tablet breakpoint mid-edit and return to the exact word', async ({ page }) => {
  const draft = await start(page);
  await page.keyboard.insertText('Mara waited.');
  await draft.locator('p span').first().evaluate(span => {
    window.getSelection()!.setBaseAndExtent(span.firstChild!, 0, span.firstChild!, 4);
  });
  await page.locator('.folio-bottom button').tap();
  const panel = page.locator('.references');
  await expect(page.locator('.margin-layer')).toHaveAttribute('aria-modal', 'true');
  await expect(panel.locator('.capture-line')).toContainText('Mara');
  await panel.getByRole('button', { name: 'Cast', exact: true }).tap();
  await panel.getByRole('button', { name: 'Add character' }).tap();
  await panel.getByLabel('Role').fill('Keeper');
  await page.setViewportSize({ width: 820, height: 1024 });
  await expect(page.locator('.margin-layer')).not.toHaveAttribute('aria-modal', 'true');
  await expect(panel.getByLabel('Role')).toHaveValue('Keeper');
  await expect(panel.getByLabel('Role')).toBeFocused();
  const paper = await page.locator('.paper').boundingBox();
  expect(paper!.x + paper!.width).toBeLessThan((await panel.boundingBox())!.x);
  await panel.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(panel.getByRole('button', { name: 'Unpin', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await panel.getByRole('button', { name: 'Return to draft' }).tap();
  await expect(draft).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.focusOffset)).toBe(4);
  await page.keyboard.insertText(' still');
  await expect(draft).toHaveText('Mara still waited.');
});

test('the format bar follows the keyboard and keeps the last typed line visible', async ({ page }) => {
  const draft = await start(page);
  await page.keyboard.insertText('A line of light. '.repeat(80));
  await viewport(page, 392, 32);
  await expect(page.locator('.folio-bottom')).toBeHidden();
  await expect.poll(async () => {
    const bar = await page.locator('.format-strip').boundingBox();
    return Math.round(bar!.y + bar!.height);
  }).toBe(424);
  await page.locator('.dash-key').tap();
  await expect(draft).toHaveText(/—$/);
  await page.keyboard.insertText('Fin');
  await expect.poll(() => page.evaluate(() => {
    const rect = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
    return rect.height > 0 && rect.top >= document.querySelector('.draft-bar')!.getBoundingClientRect().bottom &&
      rect.bottom <= document.querySelector('.format-strip')!.getBoundingClientRect().top;
  })).toBe(true);
  await page.locator('.keyboard-off').tap();
  await viewport(page, 844);
  await expect(page.locator('.folio-bottom')).toBeVisible();
  await expect(draft).toHaveText(/—Fin$/);
});

test('narrow screens can add, find and resume a chapter by name or number', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const draft = await start(page);
  await page.keyboard.insertText('Dawn broke.');
  await page.getByLabel('Chapter title').fill('The Crossing');
  await page.locator('.chapter-picker').tap();
  await page.locator('.sheet-links button').tap();
  await expect(page.getByLabel('Chapter title')).toHaveValue('Chapter 2');
  await page.locator('.chapter-picker').tap();
  const search = page.locator('.chapter-sheet input');
  await search.fill('cross');
  await expect(page.locator('.chapter-results button')).toHaveCount(1);
  await search.fill('1');
  await page.locator('.chapter-results button').tap();
  await expect(draft).toHaveText('Dawn broke.');
  await expect(page.locator('.folio-bottom a[href="/projects"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('Flow accepts composition and guards destructive soft-keyboard input', async ({ page }) => {
  await start(page);
  await page.keyboard.insertText('An island.');
  await page.locator('.draft-bar .touch-more').tap();
  await page.locator('.flow-link').tap();
  const field = page.locator('.flow-text');
  await expect(field).toBeFocused({ timeout: 20_000 });
  await viewport(page, 340);
  await expect(page.locator('.flow-page')).toHaveCSS('height', '340px');
  const accepted = await field.evaluate(element => {
    const attempt = (inputType: string, isComposing = false) =>
      element.dispatchEvent(new InputEvent('beforeinput', { inputType, isComposing, bubbles: true, cancelable: true }));
    return [attempt('deleteContentBackward'), attempt('historyUndo'), attempt('insertCompositionText', true)];
  });
  expect(accepted).toEqual([false, false, true]);
  await page.keyboard.insertText(' A bell.');
  await expect(field).toHaveValue('An island. A bell.');
  await expect(page.locator('.flow-actions [data-exit]')).toBeInViewport();
});

test('the keyboard leaves the question visible and closing the sheet preserves unsent text', async ({ page }) => {
  await start(page);
  const more = page.locator('.draft-bar .touch-more');
  const assistant = page.locator('.assistant-trigger');
  await more.tap();
  await assistant.tap();
  const field = page.locator('.reading-margin textarea').last();
  await field.fill('Is the timeline clear?');
  await viewport(page, 398);
  await expect.poll(() => field.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const sheet = node.closest('.ref-scroll')!.getBoundingClientRect();
    return rect.top >= sheet.top && rect.bottom <= sheet.bottom && sheet.bottom <= 398;
  })).toBe(true);
  await page.locator('.reading-margin .ref-heading button').tap();
  await viewport(page, 844);
  await more.tap();
  await assistant.tap();
  await expect(field).toHaveValue('Is the timeline clear?');
});
