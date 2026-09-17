#!/usr/bin/env node
/**
 * Fix-second build, Riders — the browser proofs and screenshots, against a running
 * dev server, signed in as seeded people through the password grant (the cookie
 * encoding of `runner-login.mjs`; no password is minted or rotated here).
 *
 *   node scripts/qa/fix-second-riders-shots.mjs --runner http://localhost:3063 --only payouts,wallet,account,p4
 *   node scripts/qa/fix-second-riders-shots.mjs --runner http://localhost:3063 --only account --suffix=-no-channel
 *   node scripts/qa/fix-second-riders-shots.mjs --customer http://localhost:3064 --only errand
 *
 *   payouts   P1  /payouts as Obiora Nwankwo (owes Errand cash): the Available card
 *                 shows the free balance and why; the request drawer opened at 360.
 *   wallet    P1  /wallet as Obiora Nwankwo: the hero's available figure and debt line.
 *   account   P5  /account as Sopuruchi Umeh (suspended): the on-hold notice with the
 *                 support channels ops set. `--suffix=-no-channel` is for a run against
 *                 a temporary local stub with no channel (the report names it).
 *   p4        P4  /onboarding as Uchenna Nnaji (changes requested). Her own "View" tap
 *                 is intercepted with `page.route` and its path rewritten, so the real
 *                 server action runs with another rider's path and with a `..` escape;
 *                 an untampered tap is the control.
 *   errand    P3  /errand/new as Nneka Okeke, priced for real by `customer_price_cart`.
 *                 The placed panel is drawn from a MOCKED `place_order` response
 *                 (`page.route`), so no errand is created to take the screenshot.
 *
 * Screenshots go to docs/fix-second-build/reports/riders/. Exit 0 when every check passes.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    runner: { type: 'string', default: 'http://localhost:3063' },
    customer: { type: 'string', default: 'http://localhost:3064' },
    only: { type: 'string', default: 'payouts,wallet,account,p4' },
    suffix: { type: 'string', default: '' },
  },
  strict: true,
});
const steps = new Set(args.only.split(',').map((s) => s.trim()));
const OUT = join(root, 'docs/fix-second-build/reports/riders');
const SCRATCH = join(root, '.qa/fix-second-riders');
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
const SRV = env.SUPABASE_SERVICE_ROLE_KEY;
const svc = { apikey: SRV, authorization: `Bearer ${SRV}` };
const get = async (p) => {
  const r = await fetch(`${U}/rest/v1/${p}`, { headers: svc });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(`${p.split('?')[0]}: ${JSON.stringify(j).slice(0, 200)}`);
  return j;
};

const riderFile = JSON.parse(readFileSync(join(root, '.qa/runner-credentials.json'), 'utf8'));
const riders = [riderFile, ...(riderFile.others ?? [])];
const riderByEmail = (email) => {
  const c = riders.find((r) => r.email === email);
  if (!c) throw new Error(`no QA login for ${email}`);
  return c;
};

/** Password grant, then the `@supabase/ssr` cookie encoding (`runner-login.mjs`). */
async function stateFor(email, password, tag) {
  const r = await fetch(`${U}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: ANON },
    body: JSON.stringify({ email, password }),
  });
  const session = await r.json();
  if (!session.access_token) throw new Error(`sign-in failed for ${email}`);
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
  const file = join(SCRATCH, `state-${tag}.json`);
  writeFileSync(file, JSON.stringify(state));
  return file;
}

const HIDE_DEV = 'nextjs-portal { display: none !important; }';
const VIEWPORTS = { 360: { width: 360, height: 780 }, 1280: { width: 1280, height: 900 } };

async function newContext(browser, width, statePath) {
  return browser.newContext({
    viewport: VIEWPORTS[width],
    deviceScaleFactor: width === 360 ? 2 : 1,
    isMobile: width === 360,
    hasTouch: width === 360,
    ...(statePath ? { storageState: statePath } : {}),
  });
}

async function settle(page) {
  await page.addStyleTag({ content: HIDE_DEV }).catch(() => {});
  await page.waitForTimeout(900);
}

const text = async (page) => (await page.locator('main').innerText()).replace(/\s+/g, ' ');
const overflowX = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const browser = await chromium.launch();
try {
  // --- P1 · payouts -----------------------------------------------------------
  if (steps.has('payouts')) {
    console.log('\nP1 · /payouts as Obiora Nwankwo');
    const obiora = riderByEmail('obiora-nwankwo@runner.errand.demo');
    const file = await stateFor(obiora.email, obiora.password, 'obiora');
    const [r] = await get(`runners?select=debt_kobo&user_id=eq.${obiora.runner_id}`);
    const [w] = await get(`wallets?select=balance_kobo&user_id=eq.${obiora.runner_id}`);
    const naira = (k) => `₦${Math.round(Number(k) / 100).toLocaleString('en-NG')}`;
    const free = Math.max(Number(w.balance_kobo) - Number(r.debt_kobo), 0);
    console.log(
      `         wallet ${naira(w.balance_kobo)} · owes ${naira(r.debt_kobo)} · free ${naira(free)}`,
    );
    for (const width of [360, 1280]) {
      const ctx = await newContext(browser, width, file);
      const page = await ctx.newPage();
      await page.goto(`${args.runner}/payouts`, { waitUntil: 'networkidle', timeout: 180_000 });
      await settle(page);
      const t = await text(page);
      check(
        t.includes(naira(free)),
        `${width}px: the Available card shows the free ${naira(free)}`,
      );
      check(
        t.includes(`wallet less the ${naira(r.debt_kobo)} you owe Errand from cash orders`),
        `${width}px: and says it is the wallet less the ${naira(r.debt_kobo)} owed`,
      );
      check((await overflowX(page)) <= 0, `${width}px: no horizontal scroll`);
      await page.screenshot({ path: join(OUT, `p1-payouts-${width}.png`), fullPage: true });

      if (width === 360) {
        await page.getByRole('button', { name: /Request a payout/ }).click();
        await page.getByLabel('Amount').waitFor({ timeout: 20_000 });
        await page.waitForTimeout(600);
        const amount = await page.getByLabel('Amount').inputValue();
        const drawer = (await page.locator('[role="dialog"]').innerText()).replace(/\s+/g, ' ');
        check(
          amount === String(Math.floor(free / 100)),
          'the drawer prefills the free amount, not the wallet',
          `amount=${amount}`,
        );
        check(
          drawer.includes(`Available ${naira(free)}`) &&
            drawer.includes(`less the ${naira(r.debt_kobo)} you owe Errand`),
          'the drawer says what is available and why',
        );
        await page.screenshot({ path: join(OUT, `p1-payouts-drawer-360.png`) });

        // Type the whole wallet: the client refuses before the RPC, with the server's number.
        await page.getByLabel('Amount').fill(String(Math.floor(Number(w.balance_kobo) / 100)));
        await page.getByRole('button', { name: /^Yes, send/ }).click();
        const toast = page.getByText(/You can withdraw up to/);
        await toast.waitFor({ timeout: 15_000 }).catch(() => {});
        const toastText = (await toast.count()) ? await toast.first().innerText() : '(no toast)';
        check(
          toastText.includes(naira(free)) && toastText.includes(naira(r.debt_kobo)),
          'asking for the whole wallet is refused with the free amount and the debt',
          toastText.replace(/\s+/g, ' '),
        );
        await page.screenshot({ path: join(OUT, `p1-payouts-drawer-refused-360.png`) });
      }
      await ctx.close();
    }
  }

  // --- P1 · wallet ------------------------------------------------------------
  if (steps.has('wallet')) {
    console.log('\nP1 · /wallet as Obiora Nwankwo');
    const obiora = riderByEmail('obiora-nwankwo@runner.errand.demo');
    const file = await stateFor(obiora.email, obiora.password, 'obiora');
    for (const width of [360, 1280]) {
      const ctx = await newContext(browser, width, file);
      const page = await ctx.newPage();
      await page.goto(`${args.runner}/wallet`, { waitUntil: 'networkidle', timeout: 180_000 });
      await settle(page);
      const t = await text(page);
      check(/owed to Errand/.test(t), `${width}px: the hero's sub line names what is owed`);
      check((await overflowX(page)) <= 0, `${width}px: no horizontal scroll`);
      await page.screenshot({ path: join(OUT, `p1-wallet-${width}.png`), fullPage: true });
      await ctx.close();
    }
  }

  // --- P5 · account -----------------------------------------------------------
  if (steps.has('account')) {
    console.log(`\nP5 · /account as Sopuruchi Umeh (suspended)${args.suffix}`);
    const sopuruchi = riderByEmail('sopuruchi-umeh@runner.errand.demo');
    const file = await stateFor(sopuruchi.email, sopuruchi.password, 'sopuruchi');
    for (const width of [360, 1280]) {
      const ctx = await newContext(browser, width, file);
      const page = await ctx.newPage();
      await page.goto(`${args.runner}/account`, { waitUntil: 'networkidle', timeout: 180_000 });
      await settle(page);
      const notice = page.locator('div', { hasText: /^Your account is on hold/ }).last();
      const noticeText = (await notice.count())
        ? (await notice.innerText()).replace(/\s+/g, ' ')
        : '(no notice)';
      const hrefs = (await notice.count())
        ? await notice.locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
        : [];
      console.log(`         ${width}px notice: ${noticeText}`);
      console.log(`         ${width}px hrefs: ${JSON.stringify(hrefs)}`);
      if (args.suffix === '-no-channel') {
        check(hrefs.length === 0, `${width}px: no channel set, no link drawn`);
        check(
          !/support/i.test(noticeText.replace('Errand support has paused', '')),
          `${width}px: and no dead "support" sentence`,
        );
      } else {
        check(
          hrefs.some((h) => h?.startsWith('https://wa.me/')) &&
            hrefs.some((h) => h?.startsWith('tel:')),
          `${width}px: WhatsApp and phone links from support.* settings`,
        );
      }
      check((await overflowX(page)) <= 0, `${width}px: no horizontal scroll`);
      await page.screenshot({
        path: join(OUT, `p5-account-suspended${args.suffix}-${width}.png`),
        fullPage: true,
      });
      await ctx.close();
    }
  }

  // --- P4 · onboarding --------------------------------------------------------
  if (steps.has('p4')) {
    console.log(
      "\nP4 · getKycFileUrl refuses a path outside the rider's folder (as Uchenna Nnaji)",
    );
    const uchenna = riderByEmail('uchenna-nnaji@runner.errand.demo');
    const tobe = riderByEmail('tobe-onwuka@runner.errand.demo');
    const own = await get(
      `runner_kyc_answers?select=requirement_key,file_path&runner_id=eq.${uchenna.runner_id}&file_path=not.is.null`,
    );
    const theirs = await get(
      `runner_kyc_answers?select=requirement_key,file_path&runner_id=eq.${tobe.runner_id}&file_path=not.is.null`,
    );
    const file = await stateFor(uchenna.email, uchenna.password, 'uchenna');
    const variants = [
      { name: "another rider's file", swap: (p) => theirs.find((t) => t.file_path)?.file_path },
      {
        name: 'a path escaping her folder with ..',
        swap: (p) => `${uchenna.runner_id}/../${theirs[0].file_path}`,
      },
      { name: 'her own file (control, untampered)', swap: null },
    ];
    for (const v of variants) {
      const ctx = await newContext(browser, 360, file);
      const page = await ctx.newPage();
      let sent = null;
      let reply = null;
      await page.route(`${args.runner}/onboarding`, async (route) => {
        const req = route.request();
        const body = req.postData() ?? '';
        const hit = own.find((o) => body.includes(o.file_path));
        if (sent !== null || req.method() !== 'POST' || !req.headers()['next-action'] || !hit) {
          return route.continue();
        }
        const postData = v.swap ? body.split(hit.file_path).join(v.swap(hit.file_path)) : body;
        sent = postData;
        try {
          const response = await route.fetch({ postData });
          reply = await response.text();
          const headers = { ...response.headers() };
          delete headers['content-encoding'];
          delete headers['content-length'];
          return route.fulfill({ status: response.status(), headers, body: reply });
        } catch (e) {
          reply = `route error: ${String(e.message).slice(0, 200)}`;
          return route.abort();
        }
      });
      page.on('popup', (p) => p.close().catch(() => {}));
      await page.goto(`${args.runner}/onboarding`, { waitUntil: 'networkidle', timeout: 180_000 });
      await settle(page);

      // Walk the step tabs until one has a file with a View button.
      const tabs = page.locator('[role="tab"]');
      const n = await tabs.count();
      let viewed = false;
      for (let i = 0; i < n && !viewed; i++) {
        await tabs.nth(i).click();
        await page.waitForTimeout(300);
        const view = page.getByRole('button', { name: /^View$/ });
        if (await view.count()) {
          await view.first().click();
          viewed = true;
        }
      }
      check(viewed, `found a file step with View (${v.name})`);
      for (let i = 0; i < 40 && reply === null; i++) await page.waitForTimeout(250);
      await page.waitForTimeout(800);
      const replyLine = (reply ?? '').split('\n').find((l) => l.includes('"ok"')) ?? reply;
      console.log(`         sent:  ${(sent ?? '').slice(0, 160)}`);
      console.log(`         reply: ${replyLine}`);
      if (v.swap) {
        check(
          /"ok":false/.test(reply ?? '') &&
            /That file does not belong to you\./.test(reply ?? '') &&
            /"code":"forbidden"/.test(reply ?? ''),
          `refused: ${v.name}`,
        );
        if (!v.name.includes('..')) {
          await page.screenshot({ path: join(OUT, 'p4-onboarding-refused-360.png') });
        }
      } else {
        check(
          /"ok":true/.test(reply ?? '') && /token=/.test(reply ?? ''),
          'her own path still gets a signed URL',
        );
      }
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await ctx.close();
    }
  }

  // --- P3 · errand form --------------------------------------------------------
  if (steps.has('errand')) {
    console.log('\nP3 · /errand/new as Nneka Okeke');
    const custFile = JSON.parse(readFileSync(join(root, '.qa/customer-credentials.json'), 'utf8'));
    const custMap = custFile.customers ?? custFile;
    const cust = custMap['239b2d17-2ccc-4c55-8f06-860e069f02c7'] ?? Object.values(custMap)[0];
    const file = await stateFor(cust.email, cust.password, 'nneka');
    for (const width of [360, 1280]) {
      const ctx = await newContext(browser, width, file);
      const page = await ctx.newPage();
      await page.goto(`${args.customer}/errand/new`, {
        waitUntil: 'networkidle',
        timeout: 180_000,
      });
      await settle(page);
      await page
        .locator('#errand-description')
        .fill(
          'Two loaves of Agege bread from the bakery beside Oye Market, and a tin of Peak milk.',
        );
      await page.locator('#errand-budget').fill('4500');
      await page.locator('#errand-line1').fill('12 Market Road');
      const place = page.getByRole('button', { name: /Place errand · ₦/ });
      await place.waitFor({ timeout: 30_000 });
      await page.waitForTimeout(700);
      const t = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
      check(
        !/does not (charge|hold)/i.test(t),
        `${width}px: no line says Errand does not charge or hold the budget`,
      );
      check(
        // formatNaira puts a narrow no-break space after the sign; `\s+` above made it a space.
        /Goods, up to ₦ ?4,500/.test(t),
        `${width}px: the price box has a goods row from the quote`,
      );
      check(
        t.includes('What is not spent comes back'),
        `${width}px: the box under the price says the change comes back`,
      );
      check((await overflowX(page)) <= 0, `${width}px: no horizontal scroll`);
      await page.screenshot({ path: join(OUT, `p3-errand-form-${width}.png`), fullPage: true });

      // The placed panel, from a mocked place_order: nothing is created.
      const label = await place.innerText();
      const totalNaira = Number(label.replace(/[^\d]/g, ''));
      await page.route('**/rest/v1/rpc/place_order', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            order_id: '00000000-0000-4000-8000-000000000000',
            ref: 'E00000',
            status: 'vendor_pending',
            total_kobo: totalNaira * 100,
            payment: { state: 'paid' },
          }),
        }),
      );
      await place.click();
      await page.getByText('Errand E00000 placed').waitFor({ timeout: 20_000 });
      await page.waitForTimeout(500);
      const placed = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
      check(
        placed.includes('Paid through Errand') &&
          placed.includes('Of that, for the goods') &&
          placed.includes('comes back to your Errand wallet'),
        `${width}px: the placed summary says what was paid and that unspent money comes back`,
      );
      await page.screenshot({
        path: join(OUT, `p3-errand-placed-mocked-${width}.png`),
        fullPage: true,
      });
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
