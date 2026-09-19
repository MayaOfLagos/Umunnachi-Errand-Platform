#!/usr/bin/env node
/**
 * Owner-answers build, Plans-Guards — the two admin screens this build changed,
 * in a real browser, signed in as the QA admin.
 *
 *   node scripts/qa/login.mjs --base http://localhost:3092
 *   node scripts/qa/oa-plans-shots.mjs --base http://localhost:3092
 *
 * `/plans`   must no longer carry the "2 features on sale do nothing yet"
 *            alert — because `priority_dispatch` and `surge_access` acquired
 *            readers (G2, G3), not because anything was deleted. The check
 *            below asserts the alert is gone AND that the two features are
 *            still listed on their plans.
 *
 * `/settings` must show the six new keys with a real editor each, not the raw
 *            JSON fallback: two head starts on Dispatch, three answers on
 *            Pricing plus the two G8 rows, and the expiry window on Timings.
 *
 * Shots at 360 and 1280 into docs/owner-answers-build/reports/plans-guards/.
 * The width check compares documentElement.scrollWidth with the viewport THIS
 * script set, never window.innerWidth: under mobile emulation the window grows
 * to fit its content, so that check can never fail.
 */
import { mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: { base: { type: 'string', default: 'http://localhost:3092' } },
  strict: true,
});
const OUT = join(root, 'docs/owner-answers-build/reports/plans-guards');
mkdirSync(OUT, { recursive: true });

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  — ' + detail : ''}`);
  if (!ok) failures++;
};

const SCREENS = [
  { name: 'plans', path: '/plans' },
  { name: 'settings-pricing', path: '/settings?tab=pricing' },
  { name: 'settings-dispatch', path: '/settings?tab=dispatch' },
  { name: 'settings-timings', path: '/settings?tab=timings' },
];

const browser = await chromium.launch();
try {
  for (const width of [1280, 360]) {
    const context = await browser.newContext({
      storageState: join(root, '.qa/state.json'),
      viewport: { width, height: width === 360 ? 780 : 900 },
      deviceScaleFactor: 1,
      isMobile: width === 360,
    });
    const page = await context.newPage();
    for (const screen of SCREENS) {
      await page.goto(`${args.base}${screen.path}`, {
        waitUntil: 'networkidle',
        timeout: 120_000,
      });
      await page.waitForTimeout(1200);
      await page.screenshot({
        path: join(OUT, `${screen.name}-${width}.png`),
        fullPage: true,
      });
      const overflow = await page.evaluate((w) => document.documentElement.scrollWidth - w, width);
      check(overflow <= 1, `${screen.name} at ${width} does not scroll sideways`, `${overflow}px`);

      if (screen.name === 'plans' && width === 1280) {
        const body = await page.evaluate(() => document.body.innerText);
        check(
          !/do(es)? nothing yet/i.test(body),
          '/plans no longer says a feature on sale does nothing',
          body.match(/.{0,60}nothing yet.{0,60}/i)?.[0] ?? '(no such text)',
        );
        check(
          /Priority dispatch/i.test(body) && /Surge trips/i.test(body),
          'and both features are still listed on their plans',
        );
      }

      if (screen.name.startsWith('settings-') && width === 1280) {
        const body = await page.evaluate(() => document.body.innerText);
        const wanted = {
          'settings-dispatch': ['Priority dispatch head start', 'Surge access head start'],
          'settings-pricing': [
            'Road distance factor',
            'Which minimum basket applies',
            'Commission on money Errand adds',
            'Stall activation fee',
            'Who may see the standard commission',
          ],
          'settings-timings': ['Unpaid order expires after'],
        }[screen.name];
        for (const label of wanted) {
          check(body.includes(label), `${screen.name} shows "${label}"`);
        }
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(`\n${failures === 0 ? 'all checks passed' : `${failures} FAILED`}`);
process.exit(failures ? 1 : 0);
