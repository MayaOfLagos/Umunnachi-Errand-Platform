#!/usr/bin/env node
/**
 * Supervisor verification: all five marketing routes at 360/390/768/1280.
 * Writes to docs/marketing-build/reports/verify/.
 *
 * node scripts/qa/mkt-verify-shots.mjs --base http://localhost:3053
 *
 * Asserts no horizontal overflow and no page errors. Two filters:
 * - favicon.ico 404s: no favicon ships with the marketing app (pre-existing).
 * - _rsc= request noise: link-prefetch requests aborted by page teardown
 *   (`requestfailed ... ERR_ABORTED`) are Playwright-session artifacts, not
 *   page defects — both phase harnesses filter them the same way. All five
 *   routes exist on merged main, so a genuinely missing route would surface
 *   as a page-level 404 body, not a filtered prefetch.
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3053' },
    out: { type: 'string', default: 'docs/marketing-build/reports/verify' },
    routes: { type: 'string', default: '/,/diaspora,/stalls,/riders,/referrals' },
    widths: { type: 'string', default: '360,390,768,1280' },
  },
  strict: true,
});

const outDir = resolve(root, args.out);
mkdirSync(outDir, { recursive: true });

const routes = args.routes
  .split(',')
  .map((r) => r.trim())
  .filter(Boolean);
const widths = args.widths
  .split(',')
  .map((w) => Number(w.trim()))
  .filter(Boolean);

const slug = (route) =>
  route === '/' ? 'home' : route.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-');

const browser = await chromium.launch();
let failures = 0;

for (const width of widths) {
  const context = await browser.newContext({
    viewport: { width, height: 780 },
    deviceScaleFactor: width < 700 ? 2 : 1,
  });
  for (const route of routes) {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const loc = m.location();
      if ((loc.url ?? '').endsWith('favicon.ico')) return;
      errors.push(`console: ${m.text()} @${loc.url ?? '?'}:${loc.lineNumber ?? '?'}`);
    });
    page.on('requestfailed', (req) => {
      if (req.url().includes('_rsc=')) return;
      errors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText ?? ''}`);
    });
    page.on('response', (res) => {
      if (res.status() >= 400 && !res.url().includes('_rsc='))
        errors.push(`HTTP ${res.status()}: ${res.url()}`);
    });
    try {
      await page.goto(`${args.base}${route}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
      await page.waitForTimeout(2500);
      // Reveal-on-scroll content (`.reveal` + IntersectionObserver): walk the
      // page top-to-bottom so every section settles before the capture —
      // otherwise full-page shots freeze mid-transition transparency.
      await page.evaluate(async () => {
        await new Promise((resolve) => {
          // `scroll-behavior: smooth` (globals.css) makes stepped scrollTo() lag
          // behind the interval, so the walk never reaches lower sections on tall
          // pages — leaving `.reveal` content at opacity 0. Force instant motion.
          document.documentElement.style.scrollBehavior = 'auto';
          const h = document.documentElement.scrollHeight;
          let y = 0;
          const step = Math.max(200, Math.floor(window.innerHeight / 2));
          const t = setInterval(() => {
            y += step;
            window.scrollTo({ top: y, behavior: 'instant' });
            if (y >= h) {
              clearInterval(t);
              window.scrollTo({ top: 0, behavior: 'instant' });
              resolve(null);
            }
          }, 120);
        });
      });
      await page.waitForTimeout(1000);
      const m = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        height: document.documentElement.scrollHeight,
      }));
      const file = resolve(outDir, `${slug(route)}-${width}.png`);
      await page.screenshot({ path: file, fullPage: true });
      const problems = [];
      if (m.scrollWidth > m.innerWidth) problems.push(`overflow ${m.scrollWidth}>${m.innerWidth}`);
      problems.push(...errors);
      if (problems.length > 0) {
        failures += 1;
        console.error(`FAIL ${route} @ ${width}: ${problems.join('; ')}`);
      } else {
        console.log(`ok ${route} @ ${width} (h=${m.height})`);
      }
    } catch (e) {
      failures += 1;
      console.error(`ERROR ${route} @ ${width}: ${e.message}`);
    }
    await page.close();
  }
  await context.close();
}
await browser.close();
if (failures > 0) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log('all clear');
