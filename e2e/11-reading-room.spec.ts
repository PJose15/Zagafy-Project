import { test, expect, type Page } from '@playwright/test';
import { gotoApp } from './helpers/auth';

const draftText = 'A private line. Mara waited. Mara watched.';
const reply = { recommendation: 'The short beats hold the pause.', generatedText: 'A separate example.',
  informationGaps: [], contextUsed: ['S1'], conflictsDetected: [], confidenceNotes: [], alternatives: [] };

async function openDraft(page: Page, configured = true) {
  await page.route('**/api/ai-status', route => route.fulfill({ json: { geminiConfigured: configured } }));
  await gotoApp(page);
  await page.getByLabel('Book title').fill('A private title');
  await page.getByRole('button', { name: 'Blank page' }).click();
  const editor = page.locator('#draft-text');
  await editor.pressSequentially(draftText);
  await editor.locator('p span').first().evaluate(el => {
    window.getSelection()!.setBaseAndExtent(el.firstChild!, 16, el.firstChild!, 28);
  });
  await page.keyboard.press('Alt+a');
  const panel = page.locator('.reading-margin');
  await expect(panel.locator('.reading-clip')).toContainText('Mara waited.');
  return { panel, editor };
}

test('feedback uses the selected passage only, respects the reading style and leaves the caret intact', async ({ page }) => {
  const sent: string[] = [];
  await page.route('**/api/chat', async route => {
    sent.push(route.request().postData()!);
    await route.fulfill({ json: { structured: reply } });
  });
  const { panel, editor } = await openDraft(page);
  await panel.getByLabel('Reading style').selectOption('editor');
  await panel.getByRole('button', { name: 'Read for voice' }).click();
  await panel.locator('summary').click();
  await expect(panel.locator('.reading-preview')).toContainText('Mara waited.');
  expect(sent).toHaveLength(0);
  await panel.locator('button[type=submit]').click();
  await expect(panel.getByRole('log')).toContainText(reply.recommendation);
  await expect(panel.getByRole('log')).not.toContainText(reply.generatedText);
  expect(sent[0]).not.toContain('private');
  expect(sent[0]).not.toContain('watched');
  expect(JSON.parse(sent[0]).reading).toMatchObject({ tone: 'editor', task: 'voice', sources: [{ text: 'Mara waited.' }] });
  await panel.locator('.reading-form select').selectOption('sample');
  await panel.getByLabel('Your question').fill('One line, please.');
  await panel.locator('button[type=submit]').click();
  await expect(panel.getByRole('log')).toContainText(reply.generatedText);
  await expect(panel.locator('.reading-form select')).toHaveValue('ask');
  expect(JSON.parse(sent[1]).reading.sources).toEqual([]);
  expect(sent[1]).not.toContain(reply.recommendation);
  await page.keyboard.press('Escape');
  await expect(editor).toBeFocused();
  await expect.poll(() => page.evaluate(() => getSelection()?.focusOffset)).toBe(28);
  await expect(editor).toHaveText(draftText);
});

test('memory is reviewed, survives reload, can be excluded and forgotten, and never edits the draft', async ({ page }) => {
  const sent: string[] = [];
  await page.route('**/api/chat', async route => {
    sent.push(route.request().postData()!);
    await route.fulfill({ json: { structured: reply } });
  });
  const { panel, editor } = await openDraft(page);
  const memory = panel.getByRole('button', { name: 'Memory', exact: true });
  await memory.click();
  await panel.getByText('New note').click();
  await panel.getByLabel('Note for this book').fill('Keep the island unnamed.');
  await panel.getByLabel('Use in future questions').check();
  await panel.getByText('Save note').click();
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('.paper footer')).toContainText('Saved');
  await page.reload();
  await page.locator('.assistant-trigger').click();
  await expect(panel.getByLabel(/Share active notes/)).toBeChecked();
  await panel.getByLabel(/Share active notes/).uncheck();
  await panel.getByLabel('Your question').fill('What is missing?');
  await panel.locator('button[type=submit]').click();
  await expect(panel.getByRole('log')).toBeVisible();
  expect(sent[0]).not.toContain('unnamed');
  await panel.getByLabel(/Share active notes/).check();
  await panel.getByLabel('Your question').fill('Another possibility?');
  await panel.locator('button[type=submit]').click();
  await expect(panel.locator('article')).toHaveCount(4);
  expect(sent[1]).toContain('Keep the island unnamed.');
  await memory.click();
  await panel.getByText('Forget').click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(panel.getByText('Keep the island unnamed.')).toHaveCount(0);
  await expect(editor).toHaveText(draftText);
});

test('continuity needs evidence and a cancelled request never becomes feedback', async ({ page }) => {
  const { panel, editor } = await openDraft(page);
  await panel.getByRole('button', { name: 'Check continuity' }).click();
  await expect(panel.locator('button[type=submit]')).toBeDisabled();
  await panel.getByText(/Attach a story source/).click();
  await panel.getByLabel(/Chapter text/).check();
  await panel.locator('.reading-tabs button').first().click();
  let calls = 0;
  const aborted = page.waitForEvent('requestfailed', req => req.url().endsWith('/api/audit'));
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/audit', async route => {
    calls++;
    await held;
    await route.fulfill({ json: { status: 'Clear', risks: [], suggestedCorrections: [] } });
  });
  const started = page.waitForRequest('**/api/audit');
  await panel.locator('button[type=submit]').click();
  await started;
  await panel.getByText('Stop', { exact: true }).click();
  release();
  await aborted;
  await expect(panel.locator('button[type=submit]')).toBeEnabled();
  await expect(panel.getByLabel('Your question')).not.toHaveValue('');
  await expect(panel.getByRole('log')).toHaveCount(0);
  expect(calls).toBe(1);
  await panel.locator('button[type=submit]').click();
  await expect(panel.getByRole('log')).toContainText('No conflict found in the attached sources.');
  expect(calls).toBe(2);
  await expect(editor).toHaveText(draftText);
});

test('on-device rhythm review works without a configured model or a chat request', async ({ page }) => {
  let calls = 0;
  await page.route(/\/api\/(audit|chat)$/, route => { calls++; return route.abort(); });
  const { panel, editor } = await openDraft(page, false);
  await expect(panel.getByText(/Gemini is unavailable/)).toBeVisible();
  await panel.getByLabel('Remove selected passage').click();
  await panel.getByText('Review on this device').click();
  await expect(panel.locator('.reading-bars span')).toHaveText(['3', '2', '2']);
  await expect(panel.locator('.local-reading')).toContainText('opens 2 sentences');
  await expect(editor).toHaveText(draftText);
  expect(calls).toBe(0);
});
