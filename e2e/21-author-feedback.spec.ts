import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { gotoApp } from './helpers/auth';

test('beta reports are optional, separate from the manuscript and cleared on request', async ({ page }) => {
  await gotoApp(page, '/?welcome=1');
  await expect(page.locator('.new-title')).toBeVisible();
  const trigger = page.getByRole('button', { name: 'Beta feedback', exact: true });
  await expect(trigger).toHaveCount(0);
  await page.goto('/?welcome=1&beta=1');
  await expect(trigger).toBeVisible();
  await expect(page).not.toHaveURL(/beta=/);
  await page.locator('.new-title').fill('Private book title');
  await page.locator('.new-title').press('Enter');
  const draft = page.locator('#draft-text');
  await expect(draft).toBeFocused();
  await page.keyboard.type('Unpublished words.');
  await page.keyboard.press('ArrowLeft');
  await trigger.click();
  const panel = page.locator('dialog.beta-sheet');
  await expect(panel.locator('select').first()).toHaveValue('write');
  await panel.getByText('With help', { exact: true }).click();
  await panel.locator('select').last().selectOption('find');
  await panel.locator('textarea').fill('I looked under the chapter menu.');
  await page.keyboard.press('Escape');
  await expect(draft).toBeFocused();
  await page.keyboard.type(' here');
  await expect(draft).toHaveText('Unpublished words here.');
  await expect(page.locator('.paper .save-mark')).toContainText('Saved on this device');
  await page.reload();
  await expect(draft).toHaveText('Unpublished words here.');
  await trigger.click();
  await panel.getByText('Review (1)').click();
  await expect(panel.locator('blockquote')).toHaveText('I looked under the chapter menu.');
  await panel.getByRole('button', { name: /Edit/ }).click();
  await panel.locator('textarea').fill('Finding the menu took time.');
  await panel.getByText('Review (1)').click();
  const downloading = page.waitForEvent('download');
  await panel.getByText('Download feedback').click();
  const report = JSON.parse(await readFile(await (await downloading).path(), 'utf8'));
  expect(report).toEqual({ format: 'zagafy-beta-1', answers: [
    { activity: 'write', outcome: 'help', issue: 'find', comment: 'Finding the menu took time.' },
  ] });
  page.once('dialog', d => d.accept());
  await panel.getByText('End beta and clear feedback').click();
  await expect(trigger).toHaveCount(0);
  await page.reload();
  await expect(draft).toHaveText('Unpublished words here.');
  await expect(trigger).toHaveCount(0);
});

test('the desk shows a bookmarked passage and notes open for that same chapter', async ({ page }) => {
  await gotoApp(page, '/?welcome=1');
  await page.locator('.new-title').press('Enter');
  const draft = page.locator('#draft-text');
  await expect(draft).toBeFocused();
  await page.keyboard.type('The letter was blue.');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('That was a long time ago. '.repeat(15));
  await draft.locator('p span').first().evaluate(span => window.getSelection()?.collapse(span.firstChild, 10));
  await expect.poll(() => page.evaluate(() => window.getSelection()?.focusOffset)).toBe(10);
  await page.locator('.wordmark').click();
  await expect(page.locator('.folio-hero p')).toHaveText('The letter was blue.');
  await page.getByRole('link', { name: 'Continue writing' }).first().click();
  await expect(draft).toBeFocused();
  await page.keyboard.press('ControlOrMeta+k');
  const search = page.locator('.workspace-search [role=combobox]');
  await search.fill('chapter notes');
  await search.press('Enter');
  const notes = page.getByLabel('Chapter notes');
  await expect(notes).toBeVisible();
  await notes.fill('Check the color.');
  await page.keyboard.press('Escape');
  await expect(draft).toBeFocused();
  await page.keyboard.type(' received');
  await expect(draft.locator('p').first()).toHaveText('The letter received was blue.');
});

test('a Spanish phone session can find actions and remove a response', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 670 });
  await page.addInitScript(() => {
    localStorage.setItem('zagafy_profile', JSON.stringify({ preferences: { uiLocale: 'es' } }));
  });
  await gotoApp(page, '/tools?beta=1');
  const input = page.locator('.tool-search input');
  for (const [term, href] of Object.entries({
    'guardar como pdf': '/publishing?action=review', 'trabajar sin internet': '/versions?action=offline',
    'modo noche': '/settings#workspace', 'ordenar los capitulos': '/manuscript',
    'historial de cambios': '/versions', 'agrandar texto': '/write?action=type',
  })) {
    await input.fill(term);
    await expect(page.locator('.tools-page a').first(), term).toHaveAttribute('href', href);
  }
  await page.locator('.beta-trigger').click();
  const panel = page.locator('dialog.beta-sheet');
  await panel.getByText('Me bloqueé').click();
  await panel.locator('textarea').fill('No encontré el botón.');
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await panel.getByText('Eliminar esta respuesta').click();
  await expect(panel.getByText('Revisar (0)')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(input).toHaveValue('agrandar texto');
});
