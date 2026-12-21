import { test, expect, type Page } from '@playwright/test';
import { gotoApp } from './helpers/auth';

async function start(page: Page) {
  await gotoApp(page, '/');
  await page.getByLabel('Book title').fill('The Salt Archive');
  await page.getByRole('button', { name: 'Blank page' }).click();
  await expect(page.locator('#draft-text')).toBeFocused();
}

test('a selected name becomes a pinned character without changing the draft or caret', async ({ page }) => {
  await start(page);
  const draft = page.locator('#draft-text');
  const panel = page.locator('.references');
  await draft.pressSequentially('Mara Vale waited.');
  await draft.locator('p span').first().evaluate(span => {
    window.getSelection()!.setBaseAndExtent(span.firstChild!, 0, span.firstChild!, 9);
  });
  await page.keyboard.press('Alt+r');
  await expect(panel.locator('.capture-line')).toContainText('Mara Vale');
  await panel.getByRole('button', { name: 'Cast', exact: true }).click();
  await panel.getByRole('button', { name: 'Add character' }).click();
  await expect(panel.getByLabel('Character name')).toHaveValue('Mara Vale');
  await panel.getByLabel('Role').fill('Restorer');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Unpin', exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Return to draft' }).click();
  await expect(draft).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.focusOffset)).toBe(9);
  await page.keyboard.type(' still');
  await expect(draft).toHaveText('Mara Vale still waited.');
  await page.locator('.ref-button').click();
  await panel.getByRole('button', { name: 'Edit', exact: true }).click();
  await panel.getByLabel('Character name').fill('Mara Vélez');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(draft).toBeFocused();
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('.paper footer')).toContainText('Saved');
  await page.reload();
  await page.locator('.ref-button').click();
  await expect(panel.locator('.index-row')).toContainText('Mara Vélez');
  await expect(draft).toHaveText('Mara Vale still waited.');
  await panel.getByLabel('Search references').fill('velez');
  await panel.locator('.index-row').click();
  await panel.getByRole('button', { name: 'Unpin', exact: true }).click();
  await expect(panel.getByText('No chapters linked yet.')).toBeVisible();
});

test('relationships, timeline, places, rules and lore connect to the chapter and full profiles', async ({ page }) => {
  await start(page);
  const panel = page.locator('.references');
  const click = (name: string) => panel.getByRole('button', { name, exact: true }).click();
  const save = async () => { await click('Save'); await expect(panel.locator('.entry-detail')).toBeVisible(); };
  await page.locator('.ref-button').click();
  for (const name of ['Mara', 'Ivo']) {
    await click('Cast');
    await click('Add character');
    await panel.getByLabel('Character name').fill(name);
    await save();
    await click('Back');
  }
  await click('Relationships');
  await click('Add relationship');
  await panel.getByLabel('Relationship dynamics').fill('Unlikely allies');
  await panel.getByLabel('Trust', { exact: true }).fill('82');
  await save();
  await expect(panel.locator('h3')).toHaveText('Mara → Ivo');
  const trust = panel.getByRole('meter', { name: 'Trust' });
  await expect(trust).toHaveAttribute('value', '82');
  await click('Add Ivo’s perspective');
  await panel.getByLabel('Trust', { exact: true }).fill('23');
  await save();
  await expect(trust).toHaveAttribute('value', '23');
  await click('View Mara’s perspective');
  await expect(trust).toHaveAttribute('value', '82');
  await click('Back');
  await click('Back');
  for (const [tab, action, label, text] of [
    ['Places', 'Add place', 'Place name', 'Greycap Light'],
    ['Rules', 'Add rule', 'Rule', 'The lantern only burns at low tide.'],
    ['Story Bible', 'Add Bible entry', 'Entry title', 'The drowned bell'],
    ['Timeline', 'Add event', 'What happens?', 'Mara lands at Greycap.'],
  ]) {
    await click(tab);
    await click(action);
    await panel.getByLabel(label, { exact: true }).fill(text);
    await save();
    if (tab !== 'Timeline') await click('Back');
  }
  await click('Connect an entry');
  await panel.getByLabel('Choose an entry').selectOption({ label: 'Place · Greycap Light' });
  await panel.locator('.linked-line').getByText('Greycap Light', { exact: false }).first().click();
  await expect(panel.locator('h3')).toHaveText('Greycap Light');
  await expect(panel.locator('.linked-line').first()).toContainText('Mara lands at Greycap.');
  await panel.getByRole('link', { name: 'Story Index' }).click();
  await expect(page.locator('.index-book h3')).toHaveText('Greycap Light');
  await page.getByRole('link', { name: 'Chapter 1', exact: true }).click();
  await expect(panel.locator('h3')).toHaveText('Greycap Light');
  await click('Back');
  await click('Cast');
  await panel.getByRole('link', { name: 'Full character profiles' }).click();
  await expect(page.locator('main')).toContainText('Mara');
  await page.getByRole('link', { name: 'View connections' }).first().click();
  await expect(page.locator('.entry-detail')).toContainText('Mara → Ivo');
});

test('catalog opens a reference in the manuscript and returns to the same styled sentence', async ({ page }) => {
  await start(page);
  const draft = page.locator('#draft-text');
  await draft.pressSequentially('At first light, Mara came home.');
  await page.keyboard.press('ControlOrMeta+a');
  await page.getByRole('button', { name: 'Bold', exact: true }).click();
  await expect(draft.locator('strong')).toHaveText('At first light, Mara came home.');
  await draft.locator('strong').evaluate(span => window.getSelection()!.collapse(span.firstChild!, 12));
  await page.locator('.ref-button').click();
  const panel = page.locator('.references');
  await panel.getByRole('button', { name: 'Cast', exact: true }).click();
  await panel.getByRole('button', { name: 'Add character' }).click();
  await panel.getByLabel('Character name').fill('Mara');
  await panel.getByLabel('Pin to chapter').uncheck();
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await panel.getByRole('button', { name: 'Back', exact: true }).click();
  await panel.getByRole('button', { name: /Story notes/ }).click();
  await expect(panel.getByText('Mentioned in the text')).toBeVisible();
  await panel.getByRole('button', { name: 'Return to draft' }).click();
  await expect(draft).toBeFocused();
  await page.getByRole('button', { name: 'Focus', exact: true }).click();
  const url = page.url();
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('dialog').getByRole('combobox').fill('Mara');
  await page.getByRole('option', { name: /Mara/ }).click();
  await expect(page).toHaveURL(url);
  await expect(panel.locator('h3')).toHaveText('Mara');
  await panel.getByRole('button', { name: 'Return to draft' }).click();
  await expect(draft).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.focusOffset)).toBe(12);
  await expect(draft.locator('strong')).toHaveText('At first light, Mara came home.');
  await expect(page.locator('.writing')).toHaveAttribute('data-focus', 'true');
  await page.keyboard.press('Alt+r');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page.locator('.writing')).toHaveAttribute('data-focus', 'true');
});

test('a half-written reference survives Escape and a cancelled chapter switch', async ({ page }) => {
  await start(page);
  await page.keyboard.press('Alt+r');
  const panel = page.locator('.references');
  await panel.getByRole('button', { name: 'Cast', exact: true }).click();
  await panel.getByRole('button', { name: 'Add character' }).click();
  await panel.getByLabel('Character name').fill('Mara Vale');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  const url = page.url();
  let warned = false;
  page.once('dialog', async dialog => {
    warned = dialog.type() === 'confirm';
    await dialog.dismiss();
  });
  await page.locator('.draft-bar').getByRole('button', { name: 'Add chapter' }).click();
  await expect.poll(() => warned).toBe(true);
  await expect(page).toHaveURL(url);
  await page.keyboard.press('Alt+r');
  await expect(panel.getByLabel('Character name')).toHaveValue('Mara Vale');
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(panel.locator('.index-row')).toHaveCount(0);
});
