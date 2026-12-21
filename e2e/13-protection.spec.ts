import { test, expect, type Page } from '@playwright/test';
import { gotoApp } from './helpers/auth';

async function begin(page: Page) {
  await gotoApp(page);
  await page.getByLabel('Book title').fill('The Salt Archive');
  await page.getByRole('button', { name: 'Blank page' }).click();
  const draft = page.locator('#draft-text');
  await expect(draft).toBeFocused({ timeout: 20000 });
  await draft.pressSequentially('The tide turned.');
  await page.getByRole('button', { name: 'Save now', exact: true }).click();
  await expect(page.locator('.paper .save-mark')).toContainText('Saved on this device');
  return draft;
}

async function history(page: Page) {
  await page.locator('.draft-bar a[href="/versions"]').click();
  await expect(page.locator('.history-page select')).toBeVisible({ timeout: 20000 });
}

async function restore(page: Page, name: string) {
  await page.locator('.history-page').getByRole('button', { name, exact: true }).click();
  const dialog = page.getByRole('dialog', { name });
  await dialog.getByRole('button', { name, exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.vault-status')).toContainText('Restored');
}

test('preview and restore a chapter, then undo the restore from the automatic safety copy', async ({ page }) => {
  const draft = await begin(page);
  await history(page);
  await expect(page.locator('.history-list')).toContainText('Automatic backup');
  await page.getByRole('button', { name: 'Save a version' }).click();
  await page.getByLabel('Version name').fill('High tide');
  await page.getByRole('button', { name: 'Save version', exact: true }).click();
  await expect(page.locator('.history-page h2')).toHaveText('High tide');
  await page.getByRole('link', { name: 'Back to manuscript' }).click();
  await expect(draft).toBeFocused();
  await draft.press('ControlOrMeta+a');
  await page.keyboard.type('The keeper vanished.');
  await page.getByRole('button', { name: 'Save now', exact: true }).click();
  await expect(page.locator('.paper .save-mark')).toContainText('Saved');
  await history(page);
  await page.locator('.history-list button').filter({ hasText: 'High tide' }).click();
  await expect(page.locator('.compare-pages p')).toHaveText(['The tide turned.', 'The keeper vanished.']);
  await restore(page, 'Restore chapter');
  await expect(page.locator('.history-page h2')).toHaveText('Before restoration');
  await expect(page.locator('.compare-pages p')).toHaveText(['The keeper vanished.', 'The tide turned.']);
  await restore(page, 'Restore book');
  await page.goto('/write');
  await expect(draft).toHaveText('The keeper vanished.');
});

test('a blocked chapter write keeps the draft, warns the author and offers recovery after reload', async ({ page }) => {
  const draft = await begin(page);
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'chapters') throw new DOMException('Storage is full', 'QuotaExceededError');
      return original.apply(this, args);
    };
  });
  await draft.pressSequentially(' A bell rang.');
  await page.getByRole('button', { name: 'Save now', exact: true }).click();
  await expect(page.locator('.save-alert')).toContainText('Saving failed');
  await expect(draft).toHaveText('The tide turned. A bell rang.');
  await page.reload();
  await expect(draft).toHaveText('The tide turned.');
  await page.getByRole('link', { name: 'Review draft' }).click();
  await expect(page.locator('.history-page h2')).toHaveText('Interrupted save', { timeout: 20000 });
  await expect(page.locator('.compare-pages p').first()).toContainText('A bell rang.');
  await restore(page, 'Restore book');
  await page.goto('/write');
  await expect(draft).toHaveText('The tide turned. A bell rang.');
  await expect(page.locator('.save-alert')).toHaveCount(0);
});

test('a stale tab cannot overwrite another author’s edit even without BroadcastChannel', async ({ page, context }) => {
  const draft = await begin(page);
  const other = await context.newPage();
  await other.addInitScript(() => { Object.defineProperty(window, 'BroadcastChannel', { value: undefined }); });
  await other.goto(page.url());
  await expect(other.locator('#draft-text')).toHaveText('The tide turned.');
  await draft.pressSequentially(' East.');
  await page.getByRole('button', { name: 'Save now', exact: true }).click();
  await expect(page.locator('.paper .save-mark')).toContainText('Saved');
  await other.locator('#draft-text').pressSequentially(' West.');
  await other.getByRole('button', { name: 'Save now', exact: true }).click();
  await expect(other.locator('.save-alert')).toContainText('Another copy changed');
  await other.getByRole('button', { name: /Keep my version/ }).click();
  await expect(other.locator('#draft-text')).toHaveText('The tide turned. East.');
  await history(other);
  await other.locator('.history-list button').filter({ hasText: 'My copy before resolving' }).click();
  await expect(other.locator('.compare-pages p').first()).toContainText('West.');
});

test('offline editing survives a reload and imports as a separate chapter', async ({ page, context }) => {
  const draft = await begin(page);
  await context.setOffline(true);
  await draft.pressSequentially(' Fog.');
  await expect(page.locator('.paper .save-mark')).toContainText('Saved on this device · Offline');
  await context.setOffline(false);
  await history(page);
  await page.locator('.notebook summary').click();
  await page.getByRole('button', { name: 'Prepare offline copy' }).click();
  const notebook = page.getByRole('link', { name: 'Open notebook' });
  await expect(notebook).toBeVisible({ timeout: 22000 });
  const cached = await page.evaluate(async () => {
    const cache = await caches.open('zagafy-notebook-v1');
    return (await cache.keys()).map(request => new URL(request.url).pathname).sort();
  });
  expect(cached).toEqual(['/offline.css', '/offline.html', '/offline.js']);
  await context.setOffline(true);
  await notebook.click();
  const field = page.locator('#draft');
  await expect(field).toHaveValue('The tide turned. Fog.');
  await field.fill('My travelling draft.');
  await page.reload();
  await expect(field).toHaveValue('My travelling draft.');
  await page.goto('/manuscript');
  await expect(field).toHaveValue('My travelling draft.');
  await context.setOffline(false);
  await page.locator('#back').click();
  await page.getByRole('button', { name: 'Add as new chapter' }).click();
  await expect(page.locator('.notebook [role=status]')).toContainText('Added as a separate chapter');
  await page.goto('/write');
  const chapters = page.getByLabel('Chapters', { exact: true });
  await chapters.selectOption({ index: 0 });
  await expect(draft).toHaveText('The tide turned. Fog.');
  await chapters.selectOption({ index: 1 });
  await expect(draft).toHaveText('My travelling draft.');
});

test('version history can restore a removed cloud chapter under a new ID', async ({ page }) => {
  test.skip(!!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, 'Synthetic deletion receipt in local storage only');
  const draft = await begin(page);
  await history(page);
  await expect(page.locator('.history-list')).toContainText('Automatic backup');
  const previous = await page.evaluate(() => new Promise<string>((resolve, reject) => {
    const project = localStorage.getItem('zagafy_active_project')!;
    const request = indexedDB.open('zagafy');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(['stories', 'chapters', 'syncMeta'], 'readwrite');
      const story = tx.objectStore('stories').get(project);
      let id: string;
      story.onsuccess = () => {
        const state = JSON.parse(story.result.data);
        id = state.chapters[0].id;
        tx.objectStore('chapters').delete(id);
        tx.objectStore('stories').put({ ...story.result, data: JSON.stringify({ ...state, chapters: [] }), chapterCount: 0 });
        tx.objectStore('syncMeta').put({ id: project, serverStoryId: 'test-book',
          serverDeletedEntities: { ['chapter:' + id]: new Date().toISOString() } });
      };
      tx.oncomplete = () => { db.close(); resolve(id); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }));
  await page.reload();
  await expect(page.locator('.compare-pages p').first()).toContainText('The tide turned.');
  await restore(page, 'Restore chapter');
  await expect(page.locator('.history-list')).toContainText('Before restoration');
  await page.goto('/write');
  await expect(draft).toHaveText('The tide turned.');
  await expect(page.getByLabel('Chapters', { exact: true })).not.toHaveValue(previous);
});

test('the offline notebook uses the current desk and hides the first account on an unbound tab', async ({ page }) => {
  test.skip(Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY), 'Synthetic bindings require a local test profile');
  await page.goto('/offline.html');
  await page.evaluate(() => {
    const key = 'zagafy_workspace_sync_owner';
    const prefix = 'zagafy.account:second:';
    localStorage.setItem(key, 'first');
    localStorage.setItem(prefix + key, 'second');
    localStorage.setItem('zagafy_active_project', 'book');
    localStorage.setItem('zagafy_notebook:book', JSON.stringify({ title: 'First', text: 'First page' }));
    localStorage.setItem(prefix + 'zagafy_notebook:book', JSON.stringify({ title: 'Second', text: 'Second page' }));
  });
  await page.goto('/offline.html?book=book');
  await expect(page.locator('#draft')).toBeHidden();
  await page.evaluate(() => sessionStorage.setItem('zagafy_notebook_scope', 'zagafy.account:second:'));
  await page.reload();
  await expect(page.locator('#draft')).toHaveValue('Second page');
  await page.locator('#draft').fill('Second revision');
  await page.evaluate(() => sessionStorage.setItem('zagafy_notebook_scope', ''));
  await page.reload();
  await expect(page.locator('#draft')).toHaveValue('First page');
});
