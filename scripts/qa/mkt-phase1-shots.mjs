#!/usr/bin/env node
/**
 * Phase-1 screenshots: /diaspora + /referrals at 360/390/768/1280.
 * Writes to docs/marketing-build/reports/phase-1/.
 *
 * node scripts/qa/mkt-phase1-shots.mjs --base http://localhost:3051
 *
 * Asserts no horizontal overflow and no page errors. Prefetch 404s for
 * routes that do not exist yet (/stalls, /riders until Phase 2) are expected
 * noise: requests carrying `_rsc=` are RSC prefetches, and failed-request
 * entries for them are filtered out rather than failed on.
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3051' },
    out: { type: 'string', default: 'docs/marketing-build/reports/phase-1' },
    routes: { type: 'string', default: '/diaspora,/referrals' },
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

const slug = (route) => route.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-');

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
      // No favicon ships with Phase 0 either; the browser's /favicon.ico
      // request 404s once per context. Pre-existing, not a route defect.
      const loc = m.location();
      if ((loc.url ?? '').endsWith('favicon.ico')) return;
      // Prefetch 404s for routes that do not exist yet (/stalls, /riders
      // until Phase 2) are expected noise — the header links prefetch on
      // desktop viewports where they are visible.
      if ((loc.url ?? '').includes('_rsc=')) return;
      errors.push(`console: ${m.text()} @${loc.url ?? '?'}:${loc.lineNumber ?? '?'}`);
    });
    page.on('requestfailed', (req) => {
      // RSC prefetch noise for routes that do not exist yet.
      if (req.url().includes('_rsc=')) return;
      errors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText ?? ''}`);
    });
    page.on('response', (res) => {
      if (res.status() >= 400 && !res.url().includes('_rsc=')) {
        errors.push(`HTTP ${res.status()}: ${res.url()}`);
      }
    });
    try {
      await page.goto(`${args.base}${route}`, { waitUntil: 'load', timeout: 120_000 });
      await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
      await page.waitForTimeout(400);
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
