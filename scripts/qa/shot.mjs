#!/usr/bin/env node
/**
 * QA harness — authenticated screenshot of an admin page, plus a console/
 * page-error sweep. The standard way for agents to *look* at what they built.
 *
 *   node scripts/qa/shot.mjs --url http://localhost:3101/orders --out .qa/shots/orders.png
 *   node scripts/qa/shot.mjs --url ... --out ... --mobile          # 390×844
 *   node scripts/qa/shot.mjs --url ... --out ... --dark            # forces the dark theme
 *   node scripts/qa/shot.mjs --url ... --out ... --full            # full-page capture
 *   node scripts/qa/shot.mjs --url ... --out ... --click "text=Suspend" --wait 800
 *
 * Exit codes: 0 ok · 2 page threw / console.error fired (details on stderr) ·
 * 1 harness failure. Requires .qa/state.json from scripts/qa/login.mjs.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: a } = parseArgs({
  options: {
    url: { type: 'string' },
    out: { type: 'string' },
    mobile: { type: 'boolean', default: false },
    dark: { type: 'boolean', default: false },
    full: { type: 'boolean', default: false },
    click: { type: 'string', multiple: true, default: [] },
    wait: { type: 'string', default: '600' },
    state: { type: 'string', default: '.qa/state.json' },
  },
  strict: true,
});

if (!a.url || !a.out) {
  console.error(
    'Usage: node scripts/qa/shot.mjs --url <url> --out <file.png> [--mobile] [--dark] [--full] [--click <selector>]... [--wait ms]',
  );
  process.exit(1);
}
const statePath = resolve(root, a.state);
if (!existsSync(statePath)) {
  console.error(`No storage state at ${statePath}. Run: node scripts/qa/login.mjs --base <origin>`);
  process.exit(1);
}
mkdirSync(dirname(resolve(root, a.out)), { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  storageState: statePath,
  viewport: a.mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  deviceScaleFactor: a.mobile ? 2 : 1,
  isMobile: a.mobile,
  hasTouch: a.mobile,
  colorScheme: a.dark ? 'dark' : 'light',
});
if (a.dark) {
  // next-themes reads localStorage before first paint; set it for the origin.
  await context.addInitScript(() => {
    try {
      localStorage.setItem('theme', 'dark');
    } catch {}
  });
}

const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console.error: ${m.text()}`);
});
page.on('response', (r) => {
  if (r.status() >= 500) problems.push(`http ${r.status()}: ${r.url()}`);
});

try {
  await page.goto(a.url, { waitUntil: 'networkidle', timeout: 90_000 });
  for (const sel of a.click) {
    await page.locator(sel).first().click({ timeout: 10_000 });
    await page.waitForTimeout(Number(a.wait));
  }
  await page.waitForTimeout(Number(a.wait));
  await page.screenshot({ path: resolve(root, a.out), fullPage: a.full });
  console.log(`✓ ${a.out}  (${page.url()})`);
  if (problems.length) {
    console.error(`⚠ ${problems.length} problem(s):\n  ` + problems.join('\n  '));
    process.exitCode = 2;
  }
} catch (err) {
  console.error(`✗ ${err.message}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
