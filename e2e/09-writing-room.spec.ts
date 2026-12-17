import { expect, test } from '@playwright/test';
import { gotoApp } from './helpers/auth';

test('a new author can skip planning, write immediately and keep the book', async ({ page }) => {
  await gotoApp(page, '/?welcome=1');
  const title = page.getByLabel('Book title');
  await title.fill('Houses of the Wind');
  await title.press('Enter');
  const editor = page.locator('#draft-text');
  await expect(editor).toBeFocused();
  await page.keyboard.type('The last ship had sailed.');
  await page.getByRole('button', { name: 'Save now', exact: true }).click();
  await expect(page.locator('.paper footer')).toContainText('Saved');
  await page.goto('/genesis');
  await expect(page.getByText(/already has story material/)).toBeVisible();
  await page.goto('/write');
  await expect(editor).toHaveText('The last ship had sailed.');
});

test('guided setup keeps the answers given and makes planning optional', async ({ page }) => {
  await gotoApp(page, '/genesis');
  const name = page.getByTestId('genesis-name-input');
  await name.fill('Salt and Stone');
  await name.press('Enter');
  await page.locator('main textarea').first().fill('A daughter returns.');
  await page.getByRole('button', { name: 'Write the first chapter' }).click();
  await expect(page.locator('#draft-text')).toBeFocused();
  await expect(page.getByLabel('Chapter title')).toHaveValue('Chapter 1');
  await expect(page.locator('.workspace-header')).toContainText('Salt and Stone');
});

test('typography lasts, Focus keeps the selection, and chapter order follows the text', async ({ page }) => {
  await gotoApp(page);
  await page.getByLabel('Book title').fill('Lighthouses');
  await page.getByRole('button', { name: 'Blank page' }).click();
  const editor = page.locator('#draft-text');
  await editor.pressSequentially('Follow the light.');
  await page.keyboard.press('ControlOrMeta+a');
  const bold = page.getByRole('button', { name: 'Bold', exact: true });
  await bold.click();
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(editor.locator('strong')).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(editor.locator('strong')).toHaveText('Follow the light.');
  await page.getByRole('button', { name: 'Writing preferences' }).click();
  await page.getByLabel('Typeface').selectOption('georgia');
  await page.getByLabel('Text size').fill('24');
  await page.getByLabel('Check spelling').uncheck();
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCSS('font-size', '24px');
  await expect(editor).toHaveAttribute('spellcheck', 'false');
  await editor.press('End');
  await page.getByRole('button', { name: 'Focus', exact: true }).click();
  await expect(page.locator('.format-strip')).toBeHidden();
  await expect(page.locator('.workspace-header')).toBeHidden();
  await expect(editor).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(bold).toBeVisible();
  await page.locator('.draft-bar').getByRole('button', { name: 'Add chapter' }).click();
  await expect(page.getByLabel('Chapter title')).toHaveValue('Chapter 2');
  await page.getByRole('button', { name: 'Move Chapter 2 up' }).click();
  await expect(page.locator('.chapter-step small')).toHaveText('1 / 2');
  await page.getByRole('link', { name: 'Next chapter' }).click();
  await expect(editor.locator('strong')).toHaveText('Follow the light.');
  await page.getByRole('button', { name: 'Save now' }).click();
  await expect(page.locator('.paper footer')).toContainText('Saved');
  await page.reload();
  await expect(page.locator('.chapter-step small')).toHaveText('2 / 2');
  await expect(editor).toHaveCSS('font-size', '24px');
  await expect(editor).toHaveCSS('font-family', /Georgia/);
});

test('Flow returns to the same chapter with emphasis and fresh words intact', async ({ page }) => {
  // The local question is the default. Fail if the chapter is shared without opt-in.
  let closingRequests = 0;
  await page.route('**/api/closing-question', route => {
    closingRequests++;
    return route.fulfill({ json: { degraded: true, fallbackIndex: 0 } });
  });
  await gotoApp(page);
  await page.getByRole('button', { name: 'Blank page' }).click();
  const editor = page.locator('#draft-text');
  await editor.pressSequentially('The sea lay still.');
  await editor.locator('p span').first().evaluate(span => {
    const node = span.firstChild!;
    window.getSelection()?.setBaseAndExtent(node, 0, node, 7);
  });
  await page.getByRole('button', { name: 'Bold', exact: true }).click();
  await expect(editor.locator('strong')).toHaveText('The sea');
  await editor.locator('p').evaluate(p => {
    const node = p.lastElementChild!.firstChild!;
    window.getSelection()?.collapse(node, 4);
  });
  const url = page.url();
  await Promise.all([
    page.waitForURL('**/flow', { timeout: 20_000 }),
    page.locator('.flow-link').click(),
  ]);
  const flow = page.locator('.flow-text');
  await expect(flow).toHaveValue('The sea lay still.');
  await expect.poll(() => flow.evaluate(el => (el as HTMLTextAreaElement).selectionStart)).toBe(11);
  await page.keyboard.type(' perfectly');
  await expect(flow).toHaveValue('The sea lay perfectly still.');
  await page.getByRole('button', { name: 'Exit Flow' }).click();
  await Promise.all([
    page.waitForURL(url, { timeout: 15_000 }),
    page.getByRole('button', { name: 'Close ritual' }).click(),
  ]);
  expect(closingRequests).toBe(0);
  await expect(editor).toHaveText('The sea lay perfectly still.');
  await expect.poll(() => editor.evaluate(el => {
    const selection = window.getSelection()!;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.setEnd(selection.anchorNode!, selection.anchorOffset);
    return range.toString();
  })).toBe('The sea lay perfectly');
  await expect(editor.locator('strong')).toHaveText('The sea');
});
