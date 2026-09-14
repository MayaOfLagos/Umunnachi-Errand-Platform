#!/usr/bin/env node
/**
 * QA harness — every customer screen in scope, at the widths that matter, as a
 * signed-in customer, with the two assertions the rebuild's gates depend on.
 *
 *   node scripts/qa/customer-shots.mjs --base http://localhost:3000
 *   node scripts/qa/customer-shots.mjs --routes /,/vendor/<id> --widths 360
 *   node scripts/qa/customer-shots.mjs --max-height 2000       # fail if / is taller
 *
 * For each route × width it writes `.qa/customer/<route>-<w>.png`, asserts the
 * page does not scroll sideways (`scrollWidth <= innerWidth`), and prints the
 * page height. Console errors and page errors are collected; any of those, any
 * overflow, or a route that lands on /login makes the run exit non-zero, so a
 * screenshot can never quietly pass.
 *
 * Signs in with the storage state from `scripts/qa/customer-login.mjs`.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3000' },
    out: { type: 'string', default: '.qa/customer' },
    state: { type: 'string', default: '.qa/customer-state.json' },
    routes: { type: 'string', default: '/,/search,/orders,/wallet,/profile' },
    widths: { type: 'string', default: '360,390,768,1280' },
    'max-height': { type: 'string' },
    'fold-height': { type: 'string', default: '780' },
    // A selector to wait for the *disappearance* of before the shot is taken.
    // `networkidle` fires on the document's own requests; a page whose numbers
    // arrive from an RPC after hydration — the cart, checkout — is still all
    // skeleton at that point, and a screenshot of a skeleton proves nothing.
    // Off by default, so every existing invocation behaves exactly as before.
    settle: { type: 'string', default: '' },
  },
  strict: true,
});

const statePath = resolve(root, args.state);
if (!existsSync(statePath)) {
  console.error(`✗ no storage state at ${args.state}. Run scripts/qa/customer-login.mjs first.`);
  process.exit(1);
}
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
const maxHeight = args['max-height'] ? Number(args['max-height']) : null;
const foldHeight = Number(args['fold-height']);

const slug = (route) =>
  route === '/'
    ? 'home'
    : route
        .replace(/^\//, '')
        .normalize('NFD')
        .replace(/[^\x00-\x7f]/g, '')
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/-+$/, '');

const browser = await chromium.launch();
let failures = 0;
const rows = [];

for (const width of widths) {
  const context = await browser.newContext({
    storageState: statePath,
    viewport: { width, height: foldHeight },
    deviceScaleFactor: width < 700 ? 2 : 1,
  });
  for (const route of routes) {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    try {
      await page.goto(`${args.base}${route}`, { waitUntil: 'load', timeout: 120_000 });
      await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
      if (args.settle) {
        await page
          .locator(args.settle)
          .first()
          .waitFor({ state: 'detached', timeout: 20_000 })
          .catch(() => {});
        await page.waitForTimeout(600);
      }
      await page.waitForTimeout(400);
      // The Next.js dev indicator is a fixed badge bottom-left; it is not the app.
      await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {});
      if (new URL(page.url()).pathname.startsWith('/login')) {
        throw new Error('landed on /login — the session was not accepted');
      }
      const m = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        height: document.documentElement.scrollHeight,
      }));
      const file = resolve(outDir, `${slug(route)}-${width}.png`);
      await page.screenshot({ path: file, fullPage: true });

      const problems = [];
      if (m.scrollWidth > m.innerWidth) problems.push(`overflow ${m.scrollWidth}>${m.innerWidth}`);
      if (maxHeight && width === 360 && route === '/' && m.height > maxHeight) {
        problems.push(`height ${m.height} > ${maxHeight}`);
      }
      // Hydration warnings are console errors in dev, and a hydration mismatch
      // is a bug. Third-party noise (favicon 404s) is not.
      const real = errors.filter((e) => !/favicon|manifest|404/.test(e));
      if (real.length) problems.push(`${real.length} error(s): ${real[0].slice(0, 160)}`);

      rows.push({
        route,
        width,
        height: m.height,
        ok: problems.length === 0,
        note: problems.join('; '),
      });
      if (problems.length) failures += 1;
    } catch (err) {
      rows.push({ route, width, height: null, ok: false, note: err.message.split('\n')[0] });
      failures += 1;
    } finally {
      await page.close();
    }
  }
  await context.close();
}
await browser.close();

for (const r of rows) {
  const h = r.height == null ? '   —' : String(r.height).padStart(5);
  console.log(
    `${r.ok ? '✓' : '✗'} ${String(r.width).padStart(4)}  ${h}px  ${r.route}${r.note ? `   ${r.note}` : ''}`,
  );
}
console.log(`\n${rows.length - failures}/${rows.length} passed → ${args.out}/`);
process.exit(failures ? 1 : 0);
