import { test, expect } from '@playwright/test';
import { gotoApp } from './helpers/auth';

test('collaboration follows account availability and never sends a real invitation', async ({ page }) => {
  const accounts = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) &&
    process.env.NEXT_PUBLIC_DEPLOYMENT_MODE !== 'embed';
  const requests: unknown[] = [];
  await page.route('**/api/collaborators**', route => {
    const request = route.request();
    if (request.method() === 'POST') {
      const data = request.postDataJSON();
      requests.push(data);
      return route.fulfill({ json: { ok: true, data: { collaborator: { ...data, userId: 'reader' } } } });
    }
    return route.fulfill({ json: { ok: true, data: { stories: [], collaborators: [], me: 'owner' } } });
  });
  await gotoApp(page, '/settings');
  await expect(page.getByLabel('Open Zagafy to')).toBeVisible();
  const section = page.getByTestId('collaboration');
  if (!accounts) {
    await expect(section).toHaveCount(0);
    expect(requests).toEqual([]);
    return;
  }
  await expect(section).toBeVisible();
  const form = page.getByTestId('invite-form');
  const unbound = section.getByText(/Sync this project first/);
  await expect(form.or(unbound)).toBeVisible();
  if (await form.isVisible()) {
    const email = 'editor@example.test';
    await page.getByTestId('collaborator-email').fill(email);
    await page.getByTestId('invite-collaborator').click();
    await expect(page.getByTestId('collaborator-list')).toContainText(email);
    expect(requests).toEqual([expect.objectContaining({ email, role: 'editor' })]);
  } else {
    await expect(section.getByTestId('collaborator-email')).toHaveCount(0);
    expect(requests).toEqual([]);
  }
});
