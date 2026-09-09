#!/usr/bin/env node
/**
 * Same as scripts/qa/shot.mjs but with an arbitrary --width/--height, for the
 * 360px check 01-DESIGN.md §6 insists on ("Test at 360px, not 390 — the cheap
 * Androids riders actually carry are 360") — shot.mjs only offers 390 or 1440.
 * Defaults --state to .qa/runner-state.json.
 *
 *   node scripts/qa/shot-w.mjs --url http://localhost:3405/account --out .qa/shots/account-360.png --width 360
 *   node scripts/qa/shot-w.mjs --url ... --out ... --width 360 --dark
 */
import { existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: a } = parseArgs({
  options: {
    url: { type: 'string' },
    out: { type: 'string' },
    width: { type: 'string', default: '360' },
    height: { type: 'string', default: '800' },
    dark: { type: 'boolean', default: false },
    full: { type: 'boolean', default: false },
    click: { type: 'string', multiple: true, default: [] },
    wait: { type: 'string', default: '700' },
    state: { type: 'string', default: '.qa/runner-state.json' },
  },
  strict: true,
});

if (!a.url || !a.out) {
  console.error(
    'Usage: node shot-w.mjs --url <url> --out <file.png> [--width 360] [--dark] [--full]',
  );
  process.exit(1);
}
const statePath = resolve(repoRoot, a.state);
if (!existsSync(statePath)) {
  console.error(`No storage state at ${statePath}.`);
  process.exit(1);
}
const outPath = resolve(repoRoot, a.out);
mkdirSync(dirname(outPath), { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  storageState: statePath,
  viewport: { width: Number(a.width), height: Number(a.height) },
  deviceScaleFactor: 2,
  isMobile: Number(a.width) < 500,
  hasTouch: Number(a.width) < 500,
  colorScheme: a.dark ? 'dark' : 'light',
});
if (a.dark) {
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
  await page.screenshot({ path: outPath, fullPage: a.full });
  console.log(`✓ ${outPath}  (${page.url()})`);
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
