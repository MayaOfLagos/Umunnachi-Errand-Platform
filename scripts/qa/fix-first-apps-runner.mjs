#!/usr/bin/env node
/**
 * Fix-first build, Apps — the runner app's F15 screenshots, against a running dev
 * server, signed in as seeded riders (`scripts/qa/runner-login.mjs --list`).
 *
 *   node scripts/qa/fix-first-apps-runner.mjs --base http://localhost:3055 --only rejected
 *   node scripts/qa/fix-first-apps-runner.mjs --base http://localhost:3055 --only payouts
 *
 * Neither changed surface renders on the live data, so each step is run with a
 * temporary local stub that is restored with `git checkout` afterwards (the report
 * names them):
 *   rejected  /onboarding as Uchenna Nnaji (KYC changes_requested), with the page
 *             edited to draw RejectedBanner, and to read the support links, for that
 *             status. No rider is `rejected` on the live database.
 *   payouts   /payouts as Tobe Onwuka (no bank account), "Add bank account" opened,
 *             with the drawer forced into its not-configured branch. Paystack test
 *             keys are set, so the bank list loads for real.
 *
 * Screenshots go to docs/fix-first-build/reports/apps/. Exit 0 when every check passes.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3055' },
    only: { type: 'string', default: 'rejected,payouts' },
  },
  strict: true,
});
const steps = new Set(args.only.split(',').map((s) => s.trim()));
const OUT = join(root, 'docs/fix-first-build/reports/apps');
const SCRATCH = join(root, '.qa/fix-first-apps');
mkdirSync(OUT, { recursive: true });
mkdirSync(SCRATCH, { recursive: true });

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

const env = Object.fromEntries(
  readFileSync(join(root, '.env.local'), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => {
      const i = l.indexOf('=');
      return [
        l.slice(0, i).trim(),
        l
          .slice(i + 1)
          .trim()
          .replace(/^["']|["']$/g, ''),
      ];
    }),
);
const U = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const credsFile = JSON.parse(readFileSync(join(root, '.qa/runner-credentials.json'), 'utf8'));
const riders = [credsFile, ...(credsFile.others ?? [])];
const riderByEmail = (email) => {
  const c = riders.find((r) => r.email === email);
  if (!c) throw new Error(`no QA login for ${email}`);
  return c;
};

async function stateFor(creds) {
  const r = await fetch(`${U}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: ANON },
    body: JSON.stringify({ email: creds.email, password: creds.password }),
  });
  const session = await r.json();
  if (!session.access_token) throw new Error(`sign-in failed for ${creds.email}`);
  const cookieName = `sb-${new URL(U).hostname.split('.')[0]}-auth-token`;
  const value = 'base64-' + Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const cookies = [];
  if (encodeURIComponent(value).length <= 3180) cookies.push({ name: cookieName, value });
  else
    for (let i = 0, n = 0; i < value.length; i += 3180, n++)
      cookies.push({ name: `${cookieName}.${n}`, value: value.slice(i, i + 3180) });
  const file = join(SCRATCH, `runner-state-${creds.email.split('@')[0]}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      cookies: cookies.map((c) => ({
        ...c,
        domain: 'localhost',
        path: '/',
        expires: -1,
        httpOnly: false,
        secure: false,
        sameSite: 'Lax',
      })),
      origins: [],
    }),
  );
  return file;
}

const VIEWPORTS = { 360: { width: 360, height: 780 }, 1280: { width: 1280, height: 900 } };
const newContext = (browser, w, state) =>
  browser.newContext({
    viewport: VIEWPORTS[w],
    deviceScaleFactor: w === 360 ? 2 : 1,
    isMobile: w === 360,
    hasTouch: w === 360,
    storageState: state,
  });
const settle = async (page) => {
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {});
  await page.waitForTimeout(800);
};

const browser = await chromium.launch();
try {
  if (steps.has('rejected')) {
    console.log('\n/onboarding RejectedBanner (temporary local render, as Uchenna Nnaji)');
    const state = await stateFor(riderByEmail('uchenna-nnaji@runner.errand.demo'));
    for (const w of [360, 1280]) {
      const ctx = await newContext(browser, w, state);
      const page = await ctx.newPage();
      await page.goto(`${args.base}/onboarding`, { waitUntil: 'networkidle', timeout: 120_000 });
      await settle(page);
      const banner = page.getByText('Your application was not approved');
      const links = await page
        .locator('a[href^="https://wa.me/"], a[href^="tel:"]')
        .evaluateAll((as) => as.map((a) => `${a.textContent} -> ${a.getAttribute('href')}`));
      const html = await page.content();
      check((await banner.count()) > 0, `${w}px: banner rendered`);
      check(!/2348000000000|mailto:/.test(html), `${w}px: no placeholder or mailto`);
      console.log(`         ${w}px links: ${JSON.stringify(links)}`);
      await page.screenshot({ path: join(OUT, `runner-rejected-banner-${w}.png`) });
      await ctx.close();
    }
  }

  if (steps.has('payouts')) {
    console.log('\n/payouts add-bank drawer, provider not configured (stub), as Tobe Onwuka');
    const state = await stateFor(riderByEmail('tobe-onwuka@runner.errand.demo'));
    for (const w of [360, 1280]) {
      const ctx = await newContext(browser, w, state);
      const page = await ctx.newPage();
      await page.goto(`${args.base}/payouts`, { waitUntil: 'networkidle', timeout: 120_000 });
      await settle(page);
      await page
        .getByRole('button', { name: /Add bank account/i })
        .first()
        .click();
      const note = page.getByRole('status').filter({ hasText: 'set up yet' }).first();
      await note.waitFor({ timeout: 30_000 });
      await page.waitForTimeout(900);
      const text = (await note.innerText()).replace(/\s+/g, ' ');
      const hrefs = await note
        .locator('a')
        .evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      check(!/support@errand|mailto:/.test(await page.content()), `${w}px: no mailto`, text);
      console.log(`         ${w}px hrefs: ${JSON.stringify(hrefs)}`);
      await page.screenshot({ path: join(OUT, `runner-add-bank-not-configured-${w}.png`) });
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
