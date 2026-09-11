#!/usr/bin/env node
/**
 * QA harness — screenshot every runner route at every width `01-DESIGN.md` §6
 * names, signed in as a real seeded rider, and **measure horizontal overflow at
 * each one**. That last part is the reason this exists beside `shot.mjs`: a
 * screenshot will not tell you a card is two pixels wider than the viewport at
 * 320, and 320 is the floor where a layout breaks.
 *
 *   node scripts/qa/runner-login.mjs --base http://localhost:39xx
 *   node scripts/qa/runner-widths.mjs --base http://localhost:39xx --widths 320,360,430
 *   node scripts/qa/runner-widths.mjs --dark --out docs/money-build/reports/<you>
 *   node scripts/qa/runner-widths.mjs --routes "plan=/plan,score=/score" --tag pro  *        --state .qa/pro-state.json
 *
 * It reports, per page: the rendered height, any horizontal overflow with the
 * offending elements named, a redirect if the route sent you elsewhere, and the
 * first console errors. Exit 0 clean · 2 something needs a look.
 *
 * `--routes` note: the first route in an explicit list occasionally loses its
 * navigation to a Chromium startup race on Windows, so put a throwaway warm-up
 * route first (`warmup=/account,...`) when you pass one.
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: a } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3907' },
    widths: { type: 'string', default: '360' },
    out: { type: 'string', default: 'docs/money-build/reports/kelechi' },
    state: { type: 'string', default: '.qa/runner-state.json' },
    dark: { type: 'boolean', default: false },
    routes: { type: 'string', default: '' },
    tag: { type: 'string', default: '' },
  },
  strict: true,
});

const DEFAULT_ROUTES = [
  ['today', '/'],
  ['offer', '/offer'],
  ['delivery', '/delivery'],
  ['trips', '/trips'],
  ['wallet', '/wallet'],
  ['plan', '/plan'],
  ['score', '/score'],
  ['debt', '/debt'],
  ['payouts', '/payouts'],
  ['account', '/account'],
];

const routes = a.routes
  ? a.routes.split(',').map((r) => {
      const [name, path] = r.split('=');
      return [name, path ?? `/${name}`];
    })
  : DEFAULT_ROUTES;

const widths = a.widths.split(',').map(Number);
const outDir = resolve(root, a.out);
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
let problems = 0;

for (const width of widths) {
  const context = await browser.newContext({
    storageState: resolve(root, a.state),
    viewport: { width, height: 900 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: a.dark ? 'dark' : 'light',
  });
  await context.addInitScript(
    (t) => {
      try {
        localStorage.setItem('theme', t);
      } catch {}
    },
    a.dark ? 'dark' : 'light',
  );

  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 200)}`);
  });

  for (const [name, path] of routes) {
    errors.length = 0;
    let landed = path;
    try {
      await page.goto(`${a.base}${path}`, { waitUntil: 'networkidle', timeout: 60_000 });
      await page.waitForTimeout(700);
      landed = new URL(page.url()).pathname;
    } catch (e) {
      console.log(`✗ ${name} @${width}: ${e.message.split('\n')[0]}`);
      problems += 1;
      continue;
    }

    // Today redirects to /offer when a job is waiting, so the first evaluate can
    // land mid-navigation. Settle, then measure.
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(500);
    landed = new URL(page.url()).pathname;

    const measure = () =>
      page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        height: document.documentElement.scrollHeight,
        // Anything sticking out past the viewport, named, so a screenshot does
        // not have to be squinted at.
        wide: [...document.querySelectorAll('body *')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.right > window.innerWidth + 1;
          })
          .slice(0, 4)
          .map(
            (el) => `${el.tagName.toLowerCase()}.${(el.className || '').toString().slice(0, 40)}`,
          ),
      }));
    let metrics;
    try {
      metrics = await measure();
    } catch {
      await page.waitForTimeout(1200);
      metrics = await measure();
    }

    const suffix = [a.tag, a.dark ? 'dark' : null].filter(Boolean).join('-');
    const file = `${name}-${width}${suffix ? `-${suffix}` : ''}.png`;
    await page.screenshot({ path: resolve(outDir, file), fullPage: true });

    const flags = [];
    if (metrics.overflow > 0)
      flags.push(`OVERFLOW ${metrics.overflow}px ${metrics.wide.join(' ')}`);
    if (landed !== path) flags.push(`→ ${landed}`);
    if (errors.length) flags.push(errors.slice(0, 2).join(' | '));
    if (metrics.overflow > 0 || errors.length) problems += 1;

    console.log(
      `${metrics.overflow > 0 || errors.length ? '✗' : '✓'} ${file}  h=${metrics.height}` +
        (flags.length ? `  ${flags.join('  ')}` : ''),
    );
  }

  await context.close();
}

await browser.close();
console.log(problems ? `\n${problems} page(s) need a look` : '\nno overflow, no console errors');
process.exit(problems ? 2 : 0);
