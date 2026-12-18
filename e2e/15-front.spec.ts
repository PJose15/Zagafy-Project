import { test, expect } from '@playwright/test';

const local = !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_DEPLOYMENT_MODE === 'embed';

test('a visitor can read the sample book, then browse the journal and help', async ({ page }) => {
  await page.goto('/welcome');
  await expect(page.locator('.front-hero h1')).toContainText('next novel');
  await page.getByRole('link', { name: 'Look inside' }).click();
  const tour = page.locator('.tour-spread');
  await expect(tour).toContainText('The Crossing');
  await page.locator('.tour-options').getByText('Story Index').click();
  await expect(tour).toContainText('Mara Vale');
  await tour.getByRole('button').click();
  await expect(tour).toContainText('A question of timing');
  await page.locator('.front-nav').getByText('Journal').click();
  await expect(page.locator('blockquote')).toHaveCount(3);
  await page.locator('.front-nav').getByText('Help').click();
  const search = page.getByRole('searchbox');
  await search.fill('recover a draft');
  await expect(page.locator('details')).toHaveCount(1);
  await expect(page.locator('details p')).toBeVisible();
  await search.fill('zzzz');
  await expect(page.getByText('No match yet.', { exact: false })).toBeVisible();
});

test('public pricing shows the annual total and keeps the choice through registration', async ({ page }) => {
  let payments = 0;
  await page.route('**/api/billing/**', route => { payments++; return route.abort(); });
  await page.goto('/pricing');
  const writer = page.locator('.plan-card').filter({ has: page.getByRole('heading', { name: 'Writer' }) });
  await expect(writer.locator('strong').first()).toHaveText('$12');
  await page.getByRole('link', { name: 'Yearly', exact: true }).click();
  await expect(writer.locator('strong').first()).toHaveText('$120');
  await expect(writer).toContainText('1,500 AI requests per month');
  await writer.locator('a').click();
  await expect(page).toHaveURL(/\/(sign-up|pricing)\?plan=writer&interval=yearly/);
  if (new URL(page.url()).pathname === '/pricing') await page.locator('#review a').click();
  await expect(page).toHaveURL(/sign-up\?plan=writer&interval=yearly/);
  await expect(page.locator('.chosen-plan')).toContainText('$120 per year');
  await page.locator('.chosen-plan a').click();
  await expect(page.locator('.plan-switch [aria-current]')).toHaveText('Yearly');
  expect(payments).toBe(0);
});

test('a local writer can start at the public site and resume their actual manuscript', async ({ page }) => {
  test.skip(!local, 'Requires local mode without an identity provider.');
  await page.goto('/welcome');
  await page.locator('.start-links a').first().click();
  await expect(page.locator('.arrival-paper')).toContainText('without an account');
  await page.locator('.arrival-paper .front-button').click();
  await expect(page).toHaveURL(/welcome=1/);
  await page.getByLabel('Book title').fill('Tides');
  await page.getByLabel('Book title').press('Enter');
  await expect(page.locator('#draft-text')).toBeFocused({ timeout: 20_000 });
  await page.keyboard.insertText('We waited for the tide.');
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.locator('.paper footer')).toContainText('Saved');
  await page.goto('/welcome');
  await page.locator('.front-hero .front-button').click();
  await page.locator('.arrival-paper .front-button').click();
  await expect(page.locator('.workspace-header')).toContainText('Tides');
  await page.goto('/write');
  await expect(page.locator('#draft-text')).toHaveText('We waited for the tide.');
});

test('local planning and import choices reach their respective starting screens', async ({ page }) => {
  test.skip(!local, 'Requires local mode without an identity provider.');
  for (const [path, target] of [['outline','genesis'], ['import','import']]) {
    await page.goto('/welcome');
    await page.locator('.start-links a[href$="' + path + '"]').click();
    await page.locator('.arrival-paper .front-button').click();
    await expect(page).toHaveURL('/' + target, { timeout: 20_000 });
  }
});

test('mobile navigation, language and Lamplight follow the visitor to sign-in', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/welcome');
  await page.locator('.front-light select').selectOption('night');
  await page.getByLabel('Language', { exact: true }).selectOption('es');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  const menu = page.locator('.front-menu');
  await menu.click();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await menu.click();
  await page.locator('#front-pages [href="/features"]').click();
  await expect(page.locator('#inside h1')).toContainText('Una novela');
  await page.goto('/sign-in');
  await expect(page.locator('.arrival-page h1')).toContainText('Qué bueno');
  await expect(page.locator('body')).toHaveAttribute('data-folio', 'night');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
