/**
 * Screenshots for the Zipu m flow at the three widths 02-GUIDELINES.md asks
 * for: 360 first (the cheap Androids this market carries), then 320 and 430.
 *
 * Viewport shots, not fullPage: this page has a sticky CTA and a fixed bottom
 * nav, and Chromium paints fixed elements over the middle of a stitched
 * fullPage capture. What a customer actually sees is a viewport.
 *
 * PLACE=1 makes the 360 run place a REAL errand on the shared database and
 * photograph the success panel. Off by default, because every run of it is an
 * order somebody has to look at.
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const root = process.cwd();
const base = process.env.BASE ?? 'http://localhost:3944';
const place = process.env.PLACE === '1';
const out = resolve(root, '.qa/shots');
mkdirSync(out, { recursive: true });

const widths = [360, 320, 430];
const browser = await chromium.launch();

const hideDevTools = () => {
  const css = document.createElement('style');
  css.textContent =
    'nextjs-portal,[data-nextjs-toast],#__next-build-watcher{display:none!important}';
  const put = () => document.head?.appendChild(css);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', put);
  else put();
};

for (const width of widths) {
  const context = await browser.newContext({
    storageState: resolve(root, '.qa/customer-state.json'),
    viewport: { width, height: 780 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    permissions: ['geolocation'],
    geolocation: { longitude: 6.9318, latitude: 6.1745 },
    locale: 'en-NG',
  });
  await context.addInitScript(hideDevTools);
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(`  [${width}] ${m.text().slice(0, 170)}`);
  });

  const shot = (name) => page.screenshot({ path: `${out}/${name}-${width}.png` });

  await page.goto(`${base}/errand/new`, { waitUntil: 'load', timeout: 120_000 });
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
  await shot('errand-empty');

  await page
    .locator('#errand-description')
    .fill(
      'Buy 2 loaves of Agege bread from the bakery beside Eke market and 1 tin of Peak milk. Leave them with the gateman if I do not answer.',
    );
  await page.locator('#errand-budget').fill('4500');
  await page.locator('#errand-line1').fill('12 Market Road');
  await page.locator('#errand-line2').fill('Blue gate, beside the church');
  await page.locator('#errand-label').fill('Home');
  await page.locator('button:has-text("Use my exact location")').click();
  await page.waitForTimeout(3500);

  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('errand-filled-top');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(400);
  await shot('errand-filled-bottom');

  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('p')).find((p) =>
      p.textContent?.includes('How you'),
    );
    el?.scrollIntoView({ block: 'start' });
  });
  await page.waitForTimeout(400);
  await shot('errand-payment');

  const cta = await page.locator('button:has-text("Place errand")').innerText();
  console.log(`✓ ${width}px  cta "${cta.replace(/\s+/g, ' ').trim()}"`);

  await page.locator('#errand-budget').fill('10');
  await page.waitForTimeout(700);
  await page.locator('#errand-budget').scrollIntoViewIfNeeded().catch(() => {});
  await shot('errand-budget-guard').catch(() => {});

  // LAST, because a successful placement replaces the whole form with the
  // success panel and nothing after it can find a field again.
  if (place && width === 360) {
    await page.locator('button:has-text("Place errand")').click();
    await page.waitForSelector('h2:has-text("placed")', { timeout: 90_000 });
    await page.waitForTimeout(700);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot('errand-placed');
    const t = await page.locator('body').innerText();
    console.log('  --- success panel ---');
    console.log(
      '  ' +
        t
          .slice(t.indexOf('Errand E'), t.indexOf('Errand E') + 600)
          .replace(/\n+/g, ' | ')
          .trim(),
    );
  }

  const o = await page
    .evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth }))
    .catch(() => null);
  console.log(`  ${width}px scrollWidth ${o?.doc} vs viewport ${o?.win}`);
  await context.close();
}
await browser.close();
