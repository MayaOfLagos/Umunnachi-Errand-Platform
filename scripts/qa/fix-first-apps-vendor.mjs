#!/usr/bin/env node
/**
 * Fix-first build, Apps — the vendor app's F13, F14 and F15 proofs, in a real
 * browser against a running dev server, signed in with real owner sessions.
 *
 *   node scripts/qa/fix-first-apps-vendor.mjs --base http://localhost:3054
 *   node scripts/qa/fix-first-apps-vendor.mjs --base ... --only login,unauthorized --suffix=-no-channel
 *
 * Steps (`--only` takes a comma list):
 *   login         /login signed out, 360 and 1280; reads the support line's links
 *   unauthorized  /unauthorized as Chef Obinna's owner, 360 and 1280; reads the buttons
 *   f13           as Uche Suya Spot's owner, the wizard's preview request for her own
 *                 file is rewritten in flight to (a) Ikenna Gas & Household's file and
 *                 (b) a `..` path escaping her folder; the action's reply is read back
 *   f14           as Uche Suya Spot's owner: upload a JPEG to "owner ID document" and
 *                 screenshot the inline preview (360, 1280); upload a PDF to "shop
 *                 photo", tap View, and follow the tab it opens
 *   kit           /kit's admin-locked LockedState with no support channel (360, 1280)
 *   rejected      the onboarding page for Uche Suya Spot, 360 and 1280 — used with a
 *                 temporary local edit that renders RejectedBanner (see the report)
 *   billing, billing-return, payouts
 *                 the "payments not set up" copy (plan cards, the Paystack return page,
 *                 the add-bank dialog), which only renders with no provider: used with
 *                 temporary local stubs that force that branch (see the report)
 *
 * f14 writes to the shared project: two `vendor_kyc_answers` rows of Uche Suya Spot
 * are replaced by the uploads and then PATCHed back to their original value and
 * file_path through the service role, and the uploaded objects are deleted. The two
 * `kyc.answer_saved` audit rows per upload remain. The stall's KYC status
 * (`changes_requested`) does not move: `vendor_save_kyc_answer` only moves
 * `not_started` and `rejected`.
 *
 * Screenshots go to docs/fix-first-build/reports/apps/. Exit 0 when every check passes.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3054' },
    only: { type: 'string', default: 'login,unauthorized,f13,f14,kit' },
    suffix: { type: 'string', default: '' },
  },
  strict: true,
});
const steps = new Set(args.only.split(',').map((s) => s.trim()));
const OUT = join(root, 'docs/fix-first-build/reports/apps');
mkdirSync(OUT, { recursive: true });
const SCRATCH = join(root, '.qa/fix-first-apps');
mkdirSync(SCRATCH, { recursive: true });

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

// --- env, service role, sessions --------------------------------------------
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
const SRV = env.SUPABASE_SERVICE_ROLE_KEY;
const svc = { apikey: SRV, authorization: `Bearer ${SRV}`, 'content-type': 'application/json' };
const get = async (p) => {
  const r = await fetch(`${U}/rest/v1/${p}`, { headers: svc });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(`${p.split('?')[0]}: ${JSON.stringify(j).slice(0, 200)}`);
  return j;
};

const credsFile = JSON.parse(readFileSync(join(root, '.qa/vendor-credentials.json'), 'utf8'));
const allCreds = [credsFile, ...(credsFile.others ?? [])];
const credsFor = (name) => {
  const c = allCreds.find((x) => x.vendor_name === name);
  if (!c) throw new Error(`no QA login for ${name}`);
  return c;
};

/** The same cookie encoding as scripts/qa/vendor-login.mjs. */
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
  const state = {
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
  };
  const file = join(SCRATCH, `state-${creds.vendor_id}.json`);
  writeFileSync(file, JSON.stringify(state));
  return { file, session };
}

const HIDE_DEV = 'nextjs-portal { display: none !important; }';
const VIEWPORTS = { 360: { width: 360, height: 780 }, 1280: { width: 1280, height: 900 } };

async function newContext(browser, width, statePath) {
  const context = await browser.newContext({
    viewport: VIEWPORTS[width],
    deviceScaleFactor: width === 360 ? 2 : 1,
    isMobile: width === 360,
    hasTouch: width === 360,
    ...(statePath ? { storageState: statePath } : {}),
  });
  return context;
}

async function settle(page) {
  await page.addStyleTag({ content: HIDE_DEV }).catch(() => {});
  await page.waitForTimeout(700);
}

const browser = await chromium.launch();
try {
  // --- login ----------------------------------------------------------------
  if (steps.has('login')) {
    console.log('\n/login (signed out)');
    for (const w of [360, 1280]) {
      const ctx = await newContext(browser, w);
      const page = await ctx.newPage();
      await page.goto(`${args.base}/login`, { waitUntil: 'networkidle', timeout: 120_000 });
      await settle(page);
      const line = page.locator('p', { hasText: 'Need a stall on Errand?' });
      const count = await line.count();
      const text = count ? (await line.innerText()).replace(/\s+/g, ' ') : '(line not drawn)';
      const hrefs = count
        ? await line.locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
        : [];
      const html = await page.content();
      check(
        !/0800 000 0000|2348000000000|mailto:/.test(html),
        `${w}px: no placeholder or mailto in the page`,
      );
      console.log(`         ${w}px line: ${text}`);
      console.log(`         ${w}px hrefs: ${JSON.stringify(hrefs)}`);
      await page.screenshot({
        path: join(OUT, `vendor-login${args.suffix}-${w}.png`),
        fullPage: true,
      });
      await ctx.close();
    }
  }

  // --- unauthorized -----------------------------------------------------------
  if (steps.has('unauthorized')) {
    console.log("\n/unauthorized (as Chef Obinna's Grill's owner)");
    const { file } = await stateFor(credsFor("Chef Obinna's Grill"));
    for (const w of [360, 1280]) {
      const ctx = await newContext(browser, w, file);
      const page = await ctx.newPage();
      await page.goto(`${args.base}/unauthorized`, { waitUntil: 'networkidle', timeout: 120_000 });
      await settle(page);
      const buttons = await page
        .locator('main a, main button')
        .evaluateAll((els) =>
          els.map((e) => `${e.textContent.trim()} -> ${e.getAttribute('href') ?? '(button)'}`),
        );
      const html = await page.content();
      check(!/mailto:|support@errand/.test(html), `${w}px: no mailto in the page`);
      console.log(`         ${w}px: ${JSON.stringify(buttons)}`);
      await page.screenshot({
        path: join(OUT, `vendor-unauthorized${args.suffix}-${w}.png`),
        fullPage: true,
      });
      await ctx.close();
    }
  }

  // --- f13 ------------------------------------------------------------------
  if (steps.has('f13')) {
    console.log("\nF13 · getKycFileUrl refuses another stall's path (as Uche Suya Spot's owner)");
    const uche = credsFor('Uche Suya Spot');
    const [ikenna] = await get(
      `vendors?select=id&name=eq.${encodeURIComponent('Ikenna Gas & Household')}`,
    );
    const [own] = await get(
      `vendor_kyc_answers?select=file_path&vendor_id=eq.${uche.vendor_id}&requirement_key=eq.owner_id_document`,
    );
    const [theirs] = await get(
      `vendor_kyc_answers?select=file_path&vendor_id=eq.${ikenna.id}&requirement_key=eq.owner_id_document`,
    );
    const { file } = await stateFor(uche);
    const variants = [
      { name: "another stall's file", path: theirs.file_path },
      {
        name: 'a path escaping her folder with ..',
        path: `${uche.vendor_id}/../${theirs.file_path}`,
      },
      { name: 'her own file (control, untampered)', path: null },
    ];
    for (const v of variants) {
      const ctx = await newContext(browser, 360, file);
      const page = await ctx.newPage();
      let sent = null;
      let reply = null;
      await page.route(`${args.base}/onboarding`, async (route) => {
        try {
          const req = route.request();
          const body = req.postData() ?? '';
          if (
            sent !== null ||
            req.method() !== 'POST' ||
            !req.headers()['next-action'] ||
            !body.includes(own.file_path)
          ) {
            return await route.continue();
          }
          const postData = v.path ? body.split(own.file_path).join(v.path) : body;
          sent = postData;
          const response = await route.fetch({ postData });
          reply = await response.text();
          const headers = { ...response.headers() };
          delete headers['content-encoding'];
          delete headers['content-length'];
          return await route.fulfill({ status: response.status(), headers, body: reply });
        } catch (e) {
          reply = reply ?? `route error: ${String(e.message).slice(0, 200)}`;
        }
      });
      await page.goto(`${args.base}/onboarding`, { waitUntil: 'networkidle', timeout: 120_000 });
      await settle(page);
      await page.locator('[role="tab"][title^="Owner ID"]').click();
      await page
        .getByText('We could not show this file')
        .waitFor({ timeout: 20_000 })
        .catch(() => {});
      const failedLine = await page.getByText('We could not show this file').count();
      if (v.path && !v.path.includes('..')) {
        await page.screenshot({ path: join(OUT, 'vendor-f13-refused-360.png'), fullPage: true });
      }
      const replyLine = (reply ?? '').split('\n').find((l) => l.includes('"ok"')) ?? reply;
      console.log(`         ${v.name}: sent ${sent?.slice(0, 140)}`);
      console.log(`         reply: ${replyLine}`);
      if (v.path) {
        check(
          /"ok":false/.test(reply ?? '') &&
            /That file does not belong to your stall\./.test(reply ?? '') &&
            /"code":"forbidden"/.test(reply ?? ''),
          `refused: ${v.name}`,
        );
        check(failedLine === 1, 'the step shows the quiet "could not show this file" line');
      } else {
        check(
          !/does not belong/.test(reply ?? ''),
          'her own path is not refused by the guard (storage answers; the seeded object does not exist)',
        );
      }
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await ctx.close();
    }
  }

  // --- f14 ------------------------------------------------------------------
  if (steps.has('f14')) {
    console.log("\nF14 · the upload is shown back (as Uche Suya Spot's owner)");
    const uche = credsFor('Uche Suya Spot');
    const keys = ['owner_id_document', 'shop_photo'];
    const originals = await get(
      `vendor_kyc_answers?select=requirement_key,value,file_path,updated_at&vendor_id=eq.${uche.vendor_id}&requirement_key=in.(${keys.join(',')})`,
    );
    const [kycBefore] = await get(`vendor_kyc?select=status&vendor_id=eq.${uche.vendor_id}`);
    writeFileSync(join(SCRATCH, 'uche-originals.json'), JSON.stringify(originals, null, 2));
    console.log(`   saved the two original answers (KYC ${kycBefore.status})`);

    // Sample files, made here: nobody's real document.
    const maker = await browser.newPage({ viewport: { width: 900, height: 560 } });
    await maker.setContent(`
      <body style="margin:0;font-family:Arial,sans-serif;background:#e9efe6">
        <div style="margin:30px;height:500px;border-radius:18px;background:#fff;border:3px solid #2f6b3a;padding:32px;box-sizing:border-box">
          <div style="font-size:30px;font-weight:700;color:#2f6b3a">SAMPLE IDENTITY SLIP</div>
          <div style="font-size:18px;color:#555;margin-top:6px">QA test upload, not a real document</div>
          <div style="display:flex;gap:28px;margin-top:34px">
            <div style="width:170px;height:210px;background:#cfd8cc;border-radius:10px"></div>
            <div style="font-size:22px;line-height:2.1;color:#222">
              <div>Surname: TEST</div><div>Given names: QA VENDOR</div>
              <div>NIN: 0000 000 0000</div><div>Issued: 16 SEP 2026</div>
            </div>
          </div>
        </div>
      </body>`);
    const jpg = join(SCRATCH, 'sample-id.jpg');
    await maker.screenshot({ path: jpg, type: 'jpeg', quality: 85 });
    const pdf = join(SCRATCH, 'sample-shop.pdf');
    await maker.setContent(
      '<body style="font-family:Arial"><h1>Sample shop document</h1><p>QA test upload, not a real document.</p></body>',
    );
    await maker.pdf({ path: pdf, format: 'A4' });
    await maker.close();

    const { file } = await stateFor(uche);
    const uploaded = [];
    try {
      // Image: inline preview
      const ctx = await newContext(browser, 360, file);
      const page = await ctx.newPage();
      await page.goto(`${args.base}/onboarding`, { waitUntil: 'networkidle', timeout: 120_000 });
      await settle(page);
      await page.locator('[role="tab"][title^="Owner ID"]').click();
      await page.locator('#kyc-owner_id_document-file').setInputFiles(jpg);
      await page.getByText('File uploaded').first().waitFor({ timeout: 60_000 });
      const img = page.locator('img[alt^="The file you uploaded"]');
      await img.waitFor({ timeout: 30_000 });
      await page.waitForFunction(
        () => {
          const el = document.querySelector('img[alt^="The file you uploaded"]');
          return el && el.complete && el.naturalWidth > 0;
        },
        null,
        { timeout: 30_000 },
      );
      const src = await img.getAttribute('src');
      const natural = await img.evaluate((el) => `${el.naturalWidth}x${el.naturalHeight}`);
      check(
        /\/storage\/v1\/object\/sign\/vendor-kyc\//.test(src ?? ''),
        'inline <img> is a signed vendor-kyc URL fetched in the browser',
        `${(src ?? '').split('?')[0].replace(U, '')} (${natural})`,
      );
      const html = await page.content();
      check(!html.includes('/_next/image'), 'not routed through next/image');
      const [row] = await get(
        `vendor_kyc_answers?select=file_path&vendor_id=eq.${uche.vendor_id}&requirement_key=eq.owner_id_document`,
      );
      uploaded.push(row.file_path);
      await page.waitForTimeout(4500); // let the toast leave the frame
      await page.screenshot({
        path: join(OUT, 'vendor-kyc-image-preview-360.png'),
        fullPage: true,
      });
      await ctx.close();

      const wide = await newContext(browser, 1280, file);
      const wpage = await wide.newPage();
      await wpage.goto(`${args.base}/onboarding`, { waitUntil: 'networkidle', timeout: 120_000 });
      await settle(wpage);
      await wpage.locator('[role="tab"][title^="Owner ID"]').click();
      await wpage.waitForFunction(
        () => {
          const el = document.querySelector('img[alt^="The file you uploaded"]');
          return el && el.complete && el.naturalWidth > 0;
        },
        null,
        { timeout: 30_000 },
      );
      await wpage.waitForTimeout(500);
      await wpage.screenshot({
        path: join(OUT, 'vendor-kyc-image-preview-1280.png'),
        fullPage: true,
      });

      // PDF: the synchronous tab
      await wpage.locator('[role="tab"][title="Photo of your shop"]').click();
      await wpage.locator('#kyc-shop_photo-file').setInputFiles(pdf);
      await wpage.getByText('File uploaded').first().waitFor({ timeout: 60_000 });
      const [row2] = await get(
        `vendor_kyc_answers?select=file_path,value&vendor_id=eq.${uche.vendor_id}&requirement_key=eq.shop_photo`,
      );
      uploaded.push(row2.file_path);
      const imgs = await wpage.locator('img[alt^="The file you uploaded"]').count();
      check(imgs === 0, 'a PDF is not drawn inline');
      const view = wpage.getByRole('button', { name: 'View' });
      check((await view.count()) === 1, 'a PDF gets the View button');
      const [popup] = await Promise.all([wide.waitForEvent('page'), view.click()]);
      const firstUrl = popup.url();
      const opener = await popup.evaluate(() => window.opener === null).catch(() => 'unreadable');
      // Headless Chromium hands a PDF to the download manager, so the navigation itself
      // reports ERR_ABORTED; the request the tab makes is the proof of where it went.
      const signedRequest = await popup
        .waitForRequest(/\/storage\/v1\/object\/sign\/vendor-kyc\//, { timeout: 30_000 })
        .catch(() => null);
      check(
        firstUrl === 'about:blank',
        'the tab opened synchronously inside the tap (about:blank first)',
        firstUrl,
      );
      check(opener === true, 'window.opener is null in the tab');
      check(
        signedRequest !== null && signedRequest.isNavigationRequest(),
        'then the tab navigated to the signed PDF URL',
        signedRequest ? signedRequest.url().split('?')[0].replace(U, '') : 'no request',
      );
      await popup.close();
      await wpage.waitForTimeout(4500);
      await wpage.screenshot({ path: join(OUT, 'vendor-kyc-pdf-row-1280.png'), fullPage: true });
      await wide.close();

      const [kycAfter] = await get(`vendor_kyc?select=status&vendor_id=eq.${uche.vendor_id}`);
      check(
        kycAfter.status === kycBefore.status,
        'KYC status unchanged by the uploads',
        kycAfter.status,
      );
    } finally {
      for (const o of originals) {
        const r = await fetch(
          `${U}/rest/v1/vendor_kyc_answers?vendor_id=eq.${uche.vendor_id}&requirement_key=eq.${o.requirement_key}`,
          {
            method: 'PATCH',
            headers: { ...svc, prefer: 'return=minimal' },
            body: JSON.stringify({
              value: o.value,
              file_path: o.file_path,
              updated_at: o.updated_at,
            }),
          },
        );
        console.log(`   restored ${o.requirement_key}: HTTP ${r.status}`);
      }
      const now = await get(
        `vendor_kyc_answers?select=requirement_key,value,file_path,updated_at&vendor_id=eq.${uche.vendor_id}&requirement_key=in.(${keys.join(',')})`,
      );
      const same = originals.every((o) => {
        const n = now.find((x) => x.requirement_key === o.requirement_key);
        return (
          n && n.file_path === o.file_path && JSON.stringify(n.value) === JSON.stringify(o.value)
        );
      });
      check(same, 'both answers back to their original value and file_path');
      if (uploaded.length) {
        const r = await fetch(`${U}/storage/v1/object/vendor-kyc`, {
          method: 'DELETE',
          headers: svc,
          body: JSON.stringify({ prefixes: uploaded }),
        });
        const removed = await r.json().catch(() => []);
        console.log(
          `   deleted uploaded objects: HTTP ${r.status}, ${Array.isArray(removed) ? removed.length : '?'} removed`,
        );
      }
    }
  }

  // --- kit ------------------------------------------------------------------
  if (steps.has('kit')) {
    console.log('\n/kit · the admin-locked LockedState with no support channel');
    for (const w of [360, 1280]) {
      const ctx = await newContext(browser, w);
      const page = await ctx.newPage();
      await page.goto(`${args.base}/kit`, { waitUntil: 'networkidle', timeout: 180_000 });
      await settle(page);
      const lock = page.locator('[data-slot="locked-state"][data-reason="admin"]').first();
      await lock.scrollIntoViewIfNeeded();
      const actions = await lock.locator('a, button').count();
      const text = (await lock.innerText()).replace(/\s+/g, ' ');
      check(actions === 0, `${w}px: no action drawn`, text);
      await lock.screenshot({ path: join(OUT, `vendor-kit-admin-lock-no-channel-${w}.png`) });
      await ctx.close();
    }
  }

  // --- not-configured copy (needs the temporary stubs named in the report) -----
  if (steps.has('billing')) {
    console.log(
      "\n/billing plan cards with Paystack not configured (stub), as Chef Obinna's Grill's owner",
    );
    const { file } = await stateFor(credsFor("Chef Obinna's Grill"));
    for (const w of [360, 1280]) {
      const ctx = await newContext(browser, w, file);
      const page = await ctx.newPage();
      await page.goto(`${args.base}/billing`, { waitUntil: 'networkidle', timeout: 120_000 });
      await settle(page);
      const note = page.locator('p', { hasText: 'Payments aren' }).first();
      await note.scrollIntoViewIfNeeded();
      const text = (await note.innerText()).replace(/\s+/g, ' ');
      const hrefs = await note
        .locator('a')
        .evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      check(!/support@errand|mailto:/.test(await page.content()), `${w}px: no mailto`, text);
      console.log(`         ${w}px hrefs: ${JSON.stringify(hrefs)}`);
      const card = note.locator('xpath=ancestor::*[contains(@class,"rounded-card")][1]');
      await card.screenshot({ path: join(OUT, `vendor-billing-plan-not-configured-${w}.png`) });
      await ctx.close();
    }
  }
  if (steps.has('billing-return')) {
    console.log("\n/billing/return not-configured branch (stub), as Chef Obinna's Grill's owner");
    const { file } = await stateFor(credsFor("Chef Obinna's Grill"));
    for (const w of [360, 1280]) {
      const ctx = await newContext(browser, w, file);
      const page = await ctx.newPage();
      await page.goto(`${args.base}/billing/return?reference=QA-F15-REF`, {
        waitUntil: 'networkidle',
        timeout: 120_000,
      });
      await settle(page);
      const note = page.locator('p', { hasText: 'connected Paystack' }).first();
      const text = (await note.innerText()).replace(/\s+/g, ' ');
      const hrefs = await note
        .locator('a')
        .evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      check(!/support@errand|mailto:/.test(await page.content()), `${w}px: no mailto`, text);
      console.log(`         ${w}px hrefs: ${JSON.stringify(hrefs)}`);
      await page.screenshot({ path: join(OUT, `vendor-billing-return-not-configured-${w}.png`) });
      await ctx.close();
    }
  }
  if (steps.has('payouts')) {
    console.log(
      "\n/payouts add-bank dialog, provider not configured (stub), as Chef Obinna's Grill's owner",
    );
    const { file } = await stateFor(credsFor("Chef Obinna's Grill"));
    for (const w of [360, 1280]) {
      const ctx = await newContext(browser, w, file);
      const page = await ctx.newPage();
      await page.goto(`${args.base}/payouts`, { waitUntil: 'networkidle', timeout: 120_000 });
      await settle(page);
      await page
        .getByRole('button', { name: /Add bank account/ })
        .first()
        .click();
      const note = page.getByRole('status').filter({ hasText: 'set up yet' }).first();
      await note.waitFor({ timeout: 30_000 });
      await page.waitForTimeout(800);
      const text = (await note.innerText()).replace(/\s+/g, ' ');
      const hrefs = await note
        .locator('a')
        .evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      check(!/support@errand|mailto:/.test(await page.content()), `${w}px: no mailto`, text);
      console.log(`         ${w}px hrefs: ${JSON.stringify(hrefs)}`);
      await page.screenshot({ path: join(OUT, `vendor-add-bank-not-configured-${w}.png`) });
      await ctx.close();
    }
  }

  // --- rejected ---------------------------------------------------------------
  if (steps.has('rejected')) {
    console.log("\n/onboarding RejectedBanner (temporary local render, as Uche Suya Spot's owner)");
    const { file } = await stateFor(credsFor('Uche Suya Spot'));
    for (const w of [360, 1280]) {
      const ctx = await newContext(browser, w, file);
      const page = await ctx.newPage();
      await page.goto(`${args.base}/onboarding`, { waitUntil: 'networkidle', timeout: 120_000 });
      await settle(page);
      const banner = page.locator('div', { hasText: 'Your application was rejected' }).last();
      const links = await page
        .locator('a[href^="https://wa.me/"], a[href^="tel:"]')
        .evaluateAll((as) => as.map((a) => `${a.textContent} -> ${a.getAttribute('href')}`));
      console.log(`         ${w}px banner links: ${JSON.stringify(links)}`);
      check((await banner.count()) > 0, `${w}px: banner rendered`);
      await page.screenshot({ path: join(OUT, `vendor-rejected-banner${args.suffix}-${w}.png`) });
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
