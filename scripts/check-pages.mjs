// Run against a keyless production build on loopback. Each viewport gets
// isolated browser storage and a sample novel, never a real writer's draft.
import { mkdirSync, readdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

const port = Number(process.env.PORT || 3000);
const base = new URL(`http://127.0.0.1:${port}`);
const routes = readdirSync('app', { recursive: true })
  .map(file => file.replaceAll('\\', '/'))
  .filter(file => file.endsWith('/page.tsx'))
  .map(file => '/' + file.split('/').slice(0, -1).filter(part =>
    !part.startsWith('(') && !part.startsWith('[[...')).join('/'));

const book = {
  title: 'The Salt Archive', genre: ['Mystery'], language: 'English',
  synopsis: 'Mara finds an entry for tomorrow in a lighthouse journal.',
  author_intent: '', style_profile: '', scenes: [], themes: [], chat_messages: [],
  world_bible: [], foreshadowing_elements: [], ambiguities: [], canon_items: [],
  chapters: ['The Crossing', 'Low Water', 'A Storm Glass', 'The Ledger', 'A Signal', 'The Bell']
    .map((title, i) => ({ id: 'ch' + i, title, summary: 'Mara follows a sound.',
      content: 'Mara Vale heard the bell at Greycap Light.\n\nNobody had lived there for eleven years.' })),
  characters: ['Mara Vale', 'Elias Vale', 'Ivo Reed'].map((name, i) => ({
    id: 'person' + i, name, role: 'Keeper', description: 'Knows the island.', canonStatus: 'confirmed',
  })),
  locations: [{ id: 'place', name: 'Greycap Light', description: 'An island lighthouse.' }],
  timeline_events: [{ id: 'event', date: 'October 7', description: 'Mara arrives.', impact: 'The bell rings.' }],
  active_conflicts: [{ id: 'conflict', title: 'The record', description: 'Ivo denies it.', status: 'active' }],
  open_loops: [{ id: 'question', description: 'Who rang the bell?', status: 'open' }],
  world_rules: [{ id: 'rule', category: 'Geography', rule: 'The causeway floods.' }],
};

// npm run release:pages -- --extended exercises empty and populated books in
// both languages. A capture directory is optional and receives only fixtures.
const longBook = structuredClone(book);
longBook.title = 'The Wilderness of Clocks and the Last Secret of the Lighthouse at the Edge of the World';
longBook.chapters[0].title = 'Twenty Thousand Leagues Beyond the Last Tale of the Lightkeepers';
longBook.chapters[0].content += '\n\n' + 'Mara had brought a small key. '.repeat(110);
longBook.characters[0].name = 'María Leonor Fernández de la Vega y Castillo';
const profiles = process.argv.includes('--extended')
  ? [['day', 1360, 880, 'en', book], ['night', 375, 812, 'en', null],
    ['day', 768, 1024, 'es', book], ['night', 320, 658, 'es', longBook]]
  : [['day', 1360, 870, 'en', book], ['night', 375, 870, 'en', book]];
const captures = process.env.ZAGAFY_AUDIT_CAPTURES;
if (captures) mkdirSync(captures, { recursive: true });

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
let checked = 0;
const problems = [];
try {
  for (const [light, width, height, locale, sample] of profiles) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1000, reducedMotion: 'reduce' });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === base.origin ? route.continue() : route.abort();
    });
    await context.addInitScript(({ light, sample, locale }) => {
      if (window !== window.top || localStorage.getItem('releaseSample')) return;
      localStorage.setItem('zagafy_workspace', JSON.stringify({ light }));
      localStorage.setItem('zagafy_profile', JSON.stringify({ id: 'writer', preferences: { uiLocale: locale } }));
      if (sample) localStorage.setItem('zagafy_state', JSON.stringify(sample));
      localStorage.setItem('zagafy_tour_completed', 'true');
      localStorage.setItem('releaseSample', '1');
    }, { light, sample, locale });
    const page = await context.newPage();
    page.on('pageerror', error => problems.push({ light, width, route: new URL(page.url()).pathname, error: error.message }));
    for (const route of routes) {
      console.log(light, width, locale, route);
      try {
        const response = await page.goto(new URL(route, base).href);
        if (!response?.ok() || new URL(page.url()).pathname !== route) throw new Error('Page failed or redirected');
        await page.locator('main').first().waitFor({ timeout: 10_000 });
        await page.locator(`html[lang="${locale}"] body[data-folio="${light}"]`).waitFor({ timeout: 10_000 });
        if (route === '/' && sample) await page.locator('.workspace-header').getByText(sample.title).waitFor({ timeout: 10_000 });
        await page.waitForLoadState('networkidle', { timeout: 12_000 });
        await page.evaluate(async () => {
          // A paused animation or a looping writing timer must not hang the scan.
          const transitions = document.getAnimations().filter(animation =>
            animation.playState === 'running' && Number(animation.effect?.getComputedTiming().endTime) <= 1500);
          await Promise.race([
            Promise.allSettled([document.fonts.ready, ...transitions.map(animation => animation.finished)]),
            new Promise(resolve => setTimeout(resolve, 2000)),
          ]);
        });
        if (captures) {
          const name = route.slice(1).replaceAll('/', '-') || 'desk';
          await page.screenshot({ path: `${captures}/${width}-${name}.jpg`, type: 'jpeg', quality: 78, animations: 'disabled' });
        }
        const issues = await page.evaluate(paths => ({
          title: document.title.trim(),
          primaryHeadings: document.querySelectorAll('main h1').length,
          overflow: document.documentElement.scrollWidth - innerWidth,
          unknown: Array.from(document.links).filter(a => a.origin === location.origin &&
            !a.pathname.startsWith('/api/') && !paths.includes(a.pathname)).map(a => a.pathname),
        }), routes);
        const result = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        const violations = result.violations.map(v => ({ rule: v.id, nodes: v.nodes.map(n => n.target) }));
        if (!issues.title || issues.title === 'Zagafy' || issues.primaryHeadings === 0 ||
          issues.overflow > 0 || issues.unknown.length || violations.length) {
          problems.push({ light, width, route, ...issues, violations });
        }
        checked++;
      } catch (error) {
        problems.push({ light, width, route, error: error.message.slice(0, 200) });
      }
    }
    await context.close();
    console.log(`${light} ${width}px ${locale} complete, ${checked} views checked, ${problems.length} issues`);
  }
} finally {
  await browser.close();
}
if (!checked || problems.length) {
  console.error(JSON.stringify(problems, null, 2));
  process.exitCode = 1;
}
