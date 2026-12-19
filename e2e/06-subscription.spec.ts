import { test, expect } from '@playwright/test';
import { gotoApp } from './helpers/auth';

test('Writer checkout requires a review and respects billing availability', async ({ page }) => {
  const accounts = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) &&
    process.env.NEXT_PUBLIC_DEPLOYMENT_MODE !== 'embed';
  const requests: unknown[] = [];
  const testMode = process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_');
  await page.route('**/api/billing/checkout', async route => {
    requests.push(route.request().postDataJSON());
    // Only a configured Stripe test account may open a real test session.
    if (testMode) return route.continue();
    return route.fulfill({ status: 503, json: {} });
  });

  await gotoApp(page, '/settings');
  const plans = page.locator('main a[href="/pricing"]');
  if (accounts) {
    await plans.first().click();
    await expect(page.locator('.plan-account')).toBeVisible();
  } else {
    await expect(plans).toHaveCount(0);
    await page.goto('/pricing');
  }

  const writer = page.locator('.plan-card').filter({ has: page.getByRole('heading', { name: 'Writer' }) });
  await expect(writer).toBeVisible();
  const checkout = page.getByRole('button', { name: 'Continue to Stripe' });
  if (accounts && await page.locator('.plan-account').getByText(/current plan is (Writer|Author|Studio)/).count()) {
    await expect(writer.locator('a')).toHaveCount(0);
    await expect(checkout).toHaveCount(0);
    expect(requests).toEqual([]);
    return;
  }

  const choose = writer.locator('a');
  const available = accounts && (await choose.innerText()).includes('Choose');
  await choose.click();
  await expect(page.locator('#review')).toContainText('Writer · $12 per month');
  expect(requests).toEqual([]);
  if (!available) {
    await expect(page.locator('#review')).toContainText('preview');
    await expect(checkout).toHaveCount(0);
    return;
  }

  const response = page.waitForResponse('**/api/billing/checkout');
  await checkout.click();
  expect((await response).status()).toBe(testMode ? 200 : 503);
  expect(requests).toEqual([{ plan: 'writer', interval: 'monthly' }]);
  if (testMode) await expect(page).toHaveURL(/^https:\/\/checkout\.stripe\.com\//);
  else await expect(page.getByRole('alert')).toContainText('Stripe could not open');
});
