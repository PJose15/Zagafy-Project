import { expect, test, type Page } from '@playwright/test';
import { gotoApp } from './helpers/auth';

async function start(page: Page, title: string) {
  await page.getByLabel('Book title').fill(title);
  await page.getByRole('button', { name: 'Blank page' }).click();
  await expect(page.locator('#draft-text')).toBeFocused({ timeout: 20000 });
}

async function finish(page: Page, note?: string) {
  await page.getByRole('button', { name: 'Writing session', exact: true }).click();
  await page.getByRole('button', { name: 'Finish for now' }).click();
  if (note !== undefined) await page.getByLabel('A note to yourself').fill(note);
  await page.getByRole('button', { name: 'Save and return to Desk' }).click();
  await expect(page.locator('.folio-hero')).toBeVisible({ timeout: 20000 });
}

test('a return note stays outside the draft, the ritual is optional and sound stops on request', async ({ page }) => {
  await gotoApp(page);
  await start(page, 'The Ferryman');
  const draft = page.locator('#draft-text');
  await draft.pressSequentially('Fog.');
  await finish(page, 'Where is the boat?');
  await expect(page.locator('.next-line')).toContainText('Where is the boat?');
  await expect(page.locator('.week-sheet')).toContainText('You spent time');
  await page.getByRole('link', { name: 'Begin a ritual' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settle into the page' });
  await expect(dialog).toContainText('Where is the boat?');
  await dialog.getByRole('button', { name: 'Another invitation' }).click();
  await expect(dialog).toContainText('quietest sound');
  await dialog.getByLabel('Background sound').selectOption('rain');
  await dialog.getByLabel('Write in Focus mode').check();
  await dialog.getByRole('button', { name: 'Begin writing' }).click();
  await expect(draft).toBeFocused();
  await expect(draft).toHaveText('Fog.');
  await expect.poll(() => draft.evaluate(root => root.contains(getSelection()?.focusNode ?? null))).toBe(true);
  await page.keyboard.type(' Low tide.');
  await expect(draft).toHaveText('Fog. Low tide.');
  await expect(page.locator('.format-strip')).toBeHidden();
  await page.locator('.session-trigger').click();
  await dialog.getByRole('button', { name: 'Stop sound' }).click();
  await expect(dialog.getByLabel('Background sound')).toHaveValue('silent');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect.poll(() => draft.evaluate(root => root.contains(getSelection()?.focusNode ?? null))).toBe(true);
  await page.keyboard.type(' Still.');
  await expect(page.locator('.format-strip')).toBeHidden();
  await finish(page);
  await page.getByRole('button', { name: 'Clear note' }).click();
  await page.reload();
  await expect(page.locator('.next-line')).toHaveCount(0);
  await page.locator('.resume-actions .primary').click();
  await expect(draft).toHaveText('Fog. Low tide. Still.');
  await expect(dialog).toBeHidden();
});

test('a short revision counts, rest keeps progress and quiet mode hides book counts', async ({ page }) => {
  await gotoApp(page);
  await start(page, 'Low Tide');
  const draft = page.locator('#draft-text');
  await draft.pressSequentially('The rain.');
  await finish(page);
  await page.locator('.resume-actions .primary').click();
  await draft.press('ControlOrMeta+a');
  await page.keyboard.type('Rain.');
  await finish(page);
  await page.locator('.week-sheet a').click();
  const map = page.locator('.journal');
  await expect(map).toBeVisible({ timeout: 20000 });
  await expect(map.locator('.writing-totals dd')).toHaveText(['2', '< 1', '2']);
  await expect(map).toContainText('Revising counts');
  await map.getByLabel('Writing goal').selectOption('words');
  await map.getByRole('spinbutton', { name: 'Target' }).fill('2');
  await map.getByRole('button', { name: 'Save goal' }).click();
  await expect(map).toContainText('You reached your goal');
  await map.getByRole('button', { name: 'Rest today' }).click();
  await page.reload();
  await expect(map).toContainText('Your goal is paused');
  await map.getByRole('button', { name: 'Resume today' }).click();
  await expect(map).toContainText('Today · 2 of 2 words');
  await map.getByLabel('Hide counts').check();
  await expect(map.getByLabel('Show streaks')).not.toBeChecked();
  await page.locator('.wordmark').click();
  await expect(page.locator('.folio-hero')).toBeVisible();
  await expect(page.locator('.desk-page')).not.toContainText(/\bwords?\b/);
  await page.locator('.resume-actions .primary').click();
  await expect(draft).toHaveText('Rain.');
  await expect(page.locator('.paper footer')).not.toContainText(/\bword\b/);
});

test('goals and notes stay with their book when browsing combined history', async ({ page }) => {
  await gotoApp(page);
  await start(page, 'Letters');
  const draft = page.locator('#draft-text');
  await draft.pressSequentially('Dear June');
  await finish(page, 'Add the date.');
  await page.locator('.week-sheet a').click();
  await page.getByLabel('Writing goal').selectOption('days');
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.locator('.pace-line')).toContainText('1 of 3 days');
  await page.locator('.workspace-header a[href="/projects"]').click();
  await page.getByRole('button', { name: 'New book', exact: true }).click();
  await start(page, 'Greycap');
  await draft.pressSequentially('Morning.');
  await finish(page);
  await expect(page.locator('.next-line')).toHaveCount(0);
  await page.locator('.week-sheet a').click();
  await expect(page.getByLabel('Writing goal')).toHaveValue('open');
  await expect(page.locator('.map-history')).toContainText('1 session');
  await page.getByLabel('Session history for').selectOption('all');
  await expect(page.locator('.map-history')).toContainText('2 sessions');
  await expect(page.locator('.writing-totals dd').first()).toHaveText('1');
});
