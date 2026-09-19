#!/usr/bin/env node
/**
 * Fix-second build, Apps — customer-pwa proofs for A6 and A7.
 *
 *   node scripts/qa/fix2-apps-customer.mjs                                  # part A only
 *   node scripts/qa/fix2-apps-customer.mjs --base http://localhost:3067     # parts A and B
 *
 * PART A (no server). The two pure modules, transpiled from the app's own
 * TypeScript and imported:
 *   - lib/catalogue/ranking.ts: `distanceBand` at every edge; `rankStalls` never
 *     puts a featured stall before a stall in a nearer band (checked on 2,000
 *     random stall sets), does put it first inside its own band, and keeps the
 *     query's order otherwise.
 *   - lib/order-display.ts `noRiderMoney`: all four branches, including the two
 *     live data cannot reach (paid and not refunded; nothing paid).
 *
 * PART B (browser, with --base). Signed in without touching anybody's password:
 * the GoTrue admin API generates a magic-link token for the customer's existing
 * QA email and `/auth/v1/verify` exchanges it for a session, so the QA scripts
 * of the agents who also sign in as these customers keep working.
 *   - A6, as Okezie Okonkwo (village Mgbuke): the home grid's stall order is
 *     `rankStalls` applied to `customer_vendors` read with his own JWT, and on
 *     the page no featured stall sits before a stall in a nearer band.
 *   - A7, on E14738, the order Refunds' R1 proof sent through the deployed
 *     dispatch-order with no rider online: the page says no rider could be
 *     found and that everything he paid is back, and the amount on the page is
 *     the sum of the order's `refund` wallet rows (one, keyed
 *     refund:<order>:no_runner). The orders list says Refunded in full. And on
 *     E14030 (Nneka Okeke), one of the three backfilled orders, the same.
 *   - A3, Oyeagu Provisions' stall page: the renamed rows as a customer reads
 *     them ("Indomie (carton of 40)", each; no "carton · per crate"), and the
 *     "known for" line no longer splits names on their own middle dot.
 *
 * Screenshots go to docs/fix-second-build/reports/apps/. Exit 0 when every
 * check passes.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: { base: { type: 'string' } },
  strict: true,
});
const OUT = join(root, 'docs/fix-second-build/reports/apps');
mkdirSync(OUT, { recursive: true });
const SCRATCH = join(root, '.qa/fix2-apps');
mkdirSync(SCRATCH, { recursive: true });

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

// ---------------------------------------------------------------------------
// PART A
// ---------------------------------------------------------------------------
const require = createRequire(join(root, 'package.json'));
const ts = require('typescript');
const dir = mkdtempSync(join(tmpdir(), 'fix2-apps-'));
function transpile(rel, name, rewrite = (s) => s) {
  const src = readFileSync(join(root, 'apps/customer-pwa/src', rel), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const file = join(dir, name);
  writeFileSync(file, rewrite(out));
  return file;
}
transpile('lib/format.ts', 'format.mjs');
const rankingFile = transpile('lib/catalogue/ranking.ts', 'ranking.mjs');
const displayFile = transpile('lib/order-display.ts', 'order-display.mjs', (s) =>
  s.replace(/from ['"]@\/lib\/format['"]/g, "from './format.mjs'"),
);
const R = await import(pathToFileURL(rankingFile).href);
const D = await import(pathToFileURL(displayFile).href);
const { formatNaira } = await import(pathToFileURL(join(dir, 'format.mjs')).href);

console.log('\nPART A - ranking.ts and noRiderMoney, transpiled from the app');
const edges = [
  [0, 0],
  [499, 0],
  [500, 1],
  [1499, 1],
  [1500, 2],
  [2999, 2],
  [3000, 3],
  [4999, 3],
  [5000, 4],
  [7999, 4],
  [8000, 5],
  [20000, 5],
  [null, 6],
];
const bandsOk = edges.every(([m, b]) => R.distanceBand(m) === b);
check(
  bandsOk,
  'distanceBand: 500 m / 1.5 / 3 / 5 / 8 km edges, unknown last',
  edges.map(([m]) => `${m}->${R.distanceBand(m)}`).join(' '),
);

// The Mgbuke case from the live catalogue.
const mgbuke = [
  { name: "Mama Chika's Store", distanceMeters: 150, isFeatured: true },
  { name: 'Oyeagu Provisions', distanceMeters: 834, isFeatured: false },
  { name: 'Chidera Pharmacy', distanceMeters: 1020, isFeatured: false },
  { name: 'Iya Basira Amala', distanceMeters: 1122, isFeatured: false },
  { name: "Chef Obinna's Grill", distanceMeters: 1203, isFeatured: true },
  { name: 'Eke Market Fresh', distanceMeters: 1927, isFeatured: false },
  { name: 'Mama Ngozi Kitchen', distanceMeters: 2201, isFeatured: true },
];
const ranked = R.rankStalls(mgbuke).map((s) => s.name);
check(
  ranked.join('|') ===
    [
      "Mama Chika's Store",
      "Chef Obinna's Grill",
      'Oyeagu Provisions',
      'Chidera Pharmacy',
      'Iya Basira Amala',
      'Mama Ngozi Kitchen',
      'Eke Market Fresh',
    ].join('|'),
  'Mgbuke: featured Chef Obinna first inside 500 m-1.5 km; featured Mama Ngozi (2.2 km) below every stall in a nearer band, first only in her own 1.5-3 km band (over Eke Market Fresh, 1.9 km)',
  ranked.join(', '),
);
const oldOrder = [...mgbuke].sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
console.log(`         before A6 the same list read: ${oldOrder.map((s) => s.name).join(', ')}`);

let seed = 20260917;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
let violations = 0;
let orderBroken = 0;
for (let t = 0; t < 2000; t++) {
  const n = 2 + Math.floor(rnd() * 12);
  const set = Array.from({ length: n }, (_, i) => ({
    i,
    distanceMeters: rnd() < 0.05 ? null : Math.floor(rnd() * 9000),
    isFeatured: rnd() < 0.35,
  })).sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));
  set.forEach((s, k) => (s.q = k));
  const out = R.rankStalls(set);
  for (let a = 0; a < out.length; a++)
    for (let b = a + 1; b < out.length; b++) {
      const A = out[a];
      const B = out[b];
      if (
        A.isFeatured &&
        !B.isFeatured &&
        R.distanceBand(B.distanceMeters) < R.distanceBand(A.distanceMeters)
      )
        violations++;
      if (
        R.distanceBand(A.distanceMeters) === R.distanceBand(B.distanceMeters) &&
        A.isFeatured === B.isFeatured &&
        A.q > B.q
      )
        orderBroken++;
    }
}
check(
  violations === 0,
  '2,000 random sets: no featured stall ever precedes a stall in a nearer band',
  `${violations} violations`,
);
check(
  orderBroken === 0,
  'and inside a band and a featured flag the query order is kept',
  `${orderBroken} out of order`,
);

const cases = [
  [
    { total_kobo: 1220035, refunded_kobo: 1220035, paid_with: 'wallet', payment_status: null },
    'back',
    `Everything you paid, ${formatNaira(1220035)}, is back in your Errand wallet.`,
  ],
  [
    { total_kobo: 1300000, refunded_kobo: 500000, paid_with: 'wallet', payment_status: null },
    'back',
    `${formatNaira(500000)} is back in your Errand wallet.`,
  ],
  [
    { total_kobo: 551750, refunded_kobo: 0, paid_with: 'wallet', payment_status: null },
    'owed',
    'What you paid is not back in your Errand wallet yet. Message support about this order.',
  ],
  [
    { total_kobo: 551750, refunded_kobo: 0, paid_with: 'paystack', payment_status: 'settled' },
    'owed',
    'What you paid is not back in your Errand wallet yet. Message support about this order.',
  ],
  [
    { total_kobo: 551750, refunded_kobo: 0, paid_with: 'paystack', payment_status: 'pending' },
    'none',
    'Nothing was taken for it.',
  ],
  [
    { total_kobo: 551750, refunded_kobo: 0, paid_with: 'unknown', payment_status: null },
    'none',
    'Nothing was taken for it.',
  ],
];
for (const [input, kind, text] of cases) {
  const got = D.noRiderMoney(input);
  check(
    got.kind === kind && got.text === text,
    `noRiderMoney refunded ${input.refunded_kobo}/${input.total_kobo}, ${input.paid_with}/${input.payment_status ?? '-'} -> ${kind}`,
    got.text,
  );
}
check(
  D.stageMeta('no_rider').blurb === 'No rider could be found, so this order was cancelled.',
  'stage no_rider blurb says no rider could be found',
  D.stageMeta('no_rider').blurb,
);

// ---------------------------------------------------------------------------
// PART B
// ---------------------------------------------------------------------------
if (args.base) {
  const { chromium } = await import('playwright');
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
  const get = async (p, headers = svc) => {
    const r = await fetch(`${U}/rest/v1/${p}`, { headers });
    const j = await r.json();
    if (!Array.isArray(j))
      throw new Error(`${p.split('?')[0]}: ${JSON.stringify(j).slice(0, 200)}`);
    return j;
  };

  /** A session for a demo customer's existing QA email, minted without a password. */
  async function sessionFor(userId) {
    const u = await (await fetch(`${U}/auth/v1/admin/users/${userId}`, { headers: svc })).json();
    if (u.user_metadata?.demo !== true || !u.email)
      throw new Error(`${userId} is not a demo user with a QA email`);
    const link = await (
      await fetch(`${U}/auth/v1/admin/generate_link`, {
        method: 'POST',
        headers: svc,
        body: JSON.stringify({ type: 'magiclink', email: u.email }),
      })
    ).json();
    const tokenHash = link.hashed_token ?? link.properties?.hashed_token;
    if (!tokenHash) throw new Error(`generate_link: ${JSON.stringify(link).slice(0, 200)}`);
    const session = await (
      await fetch(`${U}/auth/v1/verify`, {
        method: 'POST',
        headers: { apikey: ANON, 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'magiclink', token_hash: tokenHash }),
      })
    ).json();
    if (!session.access_token) throw new Error(`verify: ${JSON.stringify(session).slice(0, 200)}`);
    const cookieName = `sb-${new URL(U).hostname.split('.')[0]}-auth-token`;
    const value = 'base64-' + Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
    const cookies = [];
    if (encodeURIComponent(value).length <= 3180) cookies.push({ name: cookieName, value });
    else
      for (let i = 0, n = 0; i < value.length; i += 3180, n++)
        cookies.push({ name: `${cookieName}.${n}`, value: value.slice(i, i + 3180) });
    const file = join(SCRATCH, `customer-state-${userId.slice(0, 8)}.json`);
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
    return { file, token: session.access_token, name: u.user_metadata?.display_name ?? u.email };
  }

  const HIDE_DEV = 'nextjs-portal { display: none !important; }';
  const VIEWPORTS = { 360: { width: 360, height: 780 }, 1280: { width: 1280, height: 900 } };
  const browser = await chromium.launch();
  async function open(width, statePath, path) {
    const context = await browser.newContext({
      viewport: VIEWPORTS[width],
      deviceScaleFactor: width === 360 ? 2 : 1,
      isMobile: width === 360,
      hasTouch: width === 360,
      storageState: statePath,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
    await page.goto(`${args.base}${path}`, { waitUntil: 'networkidle', timeout: 180_000 });
    if (new URL(page.url()).pathname.startsWith('/login'))
      throw new Error(`landed on /login for ${path}`);
    await page.addStyleTag({ content: HIDE_DEV }).catch(() => {});
    await page.waitForTimeout(900);
    return { context, page, errors };
  }
  // THE VIEWPORT WIDTH WE SET, not `window.innerWidth`. Under mobile emulation
  // the layout viewport grows to fit overflowing content, so
  // `scrollWidth <= innerWidth` can never fail and the check proved nothing
  // (admin-control build, harness note).
  const widthOk = async (page, viewport) => [
    await page.evaluate(() => document.documentElement.scrollWidth),
    viewport,
  ];

  try {
    const [r1] = await get('orders?ref=eq.E14738&select=id,customer_id,status,total_kobo');
    const [backfilled] = await get('orders?ref=eq.E14030&select=id,customer_id,status,total_kobo');

    // --- A6 -----------------------------------------------------------------
    console.log('\nPART B - A6 home, as Okezie Okonkwo');
    const okezie = await sessionFor(r1.customer_id);
    const cv = await get(
      'customer_vendors?select=name,display_name,is_open,is_featured,distance_meters,rating_avg&order=distance_meters.asc.nullslast,rating_avg.desc',
      { apikey: ANON, authorization: `Bearer ${okezie.token}` },
    );
    const open_ = cv
      .filter((v) => v.is_open)
      .map((v) => ({
        name: v.display_name || v.name,
        distanceMeters: v.distance_meters,
        isFeatured: v.is_featured,
      }));
    const expected = R.rankStalls(open_).slice(0, 6);
    console.log(
      `         customer_vendors with his JWT: ${open_.map((v) => `${v.name} ${v.distanceMeters}m${v.isFeatured ? ' F' : ''}`).join(', ')}`,
    );
    for (const w of [360, 1280]) {
      const { context, page, errors } = await open(w, okezie.file, '/');
      const section = page
        .locator('section', { has: page.getByText('Open now', { exact: true }) })
        .first();
      const names = await section
        .locator('a[href^="/vendor/"]')
        .evaluateAll((as) =>
          as.map((a) =>
            (
              a.querySelector('h3,h2,p.font-display,[class*="font-display"]')?.textContent ??
              a.textContent
            ).trim(),
          ),
        );
      const shown = names.slice(0, expected.length);
      const match = expected.every((e, k) => (shown[k] ?? '').includes(e.name));
      check(
        match,
        `${w}px: the Open now grid is rankStalls(customer_vendors)`,
        `page: ${shown.join(' | ').slice(0, 220)}`,
      );
      const [sw, iw] = await widthOk(page, w);
      check(sw <= iw, `${w}px: no sideways scroll`, `${sw}/${iw}`);
      check(
        errors.length === 0,
        `${w}px: no page or console errors`,
        errors.join(' | ').slice(0, 200),
      );
      await page.screenshot({
        path: join(OUT, `customer-home-ranking-${w}.png`),
        fullPage: w === 360,
      });
      await context.close();
    }
    const ordered = expected.map((e) => ({ ...e, band: R.distanceBand(e.distanceMeters) }));
    const bad = ordered.some((a, i) =>
      ordered.slice(i + 1).some((b) => a.isFeatured && !b.isFeatured && b.band < a.band),
    );
    check(
      !bad,
      'on the page no featured stall is before a stall in a nearer band',
      ordered.map((e) => `${e.name} b${e.band}${e.isFeatured ? ' F' : ''}`).join(', '),
    );

    // --- A7 -----------------------------------------------------------------
    for (const [order, who] of [
      [r1, okezie],
      [backfilled, await sessionFor(backfilled.customer_id)],
    ]) {
      const ref = order.id === r1.id ? 'E14738' : 'E14030';
      console.log(`\nPART B - A7 ${ref} (${who.name})`);
      const refunds = await get(
        `wallet_transactions?related_order_id=eq.${order.id}&type=eq.refund&status=eq.completed&select=amount_kobo,idempotency_key`,
      );
      const refunded = refunds.reduce((s, r) => s + Number(r.amount_kobo), 0);
      console.log(
        `         status ${order.status}, total ${order.total_kobo}, refund rows ${JSON.stringify(refunds.map((r) => [r.amount_kobo, r.idempotency_key]))}`,
      );
      const wantMoney = `Everything you paid, ${formatNaira(refunded)}, is back in your Errand wallet.`;
      for (const w of [360, 1280]) {
        const { context, page, errors } = await open(w, who.file, `/orders/${order.id}`);
        const header = (await page.locator('main section').first().innerText()).replace(
          /\s+/g,
          ' ',
        );
        const norm = (s) => s.replace(/[  ]/g, ' ');
        check(
          norm(header).includes('No rider could be found, so this order was cancelled.') &&
            norm(header).includes(norm(wantMoney)),
          `${w}px: the heading says no rider was found and everything paid is back`,
          header.slice(0, 200),
        );
        check(
          !/radius expansion/i.test(header),
          `${w}px: dispatch's internal reason is not quoted to the customer`,
        );
        const [sw, iw] = await widthOk(page, w);
        check(sw <= iw, `${w}px: no sideways scroll`, `${sw}/${iw}`);
        check(
          errors.length === 0,
          `${w}px: no page or console errors`,
          errors.join(' | ').slice(0, 200),
        );
        await page.screenshot({
          path: join(OUT, `customer-no-rider-${ref}-${w}.png`),
          fullPage: true,
        });
        await context.close();
      }
      check(
        refunded === order.total_kobo && refunds.length >= 1,
        `the amount on the page is the order's own refund rows, and it is the whole total`,
        `${refunded} of ${order.total_kobo}`,
      );
      if (ref === 'E14738')
        check(
          refunds.length === 1 && refunds[0].idempotency_key === `refund:${order.id}:no_runner`,
          'E14738 was refunded once, by R1 (key refund:<order>:no_runner)',
          refunds[0]?.idempotency_key,
        );
      for (const w of [360, 1280]) {
        const { context, page } = await open(w, who.file, '/orders');
        const row = page.locator(`a[href="/orders/${order.id}"]`);
        const rowText = (await row.innerText()).replace(/\s+/g, ' ');
        check(
          rowText.includes('No rider found') && rowText.includes('Refunded in full'),
          `${w}px orders list: ${ref} reads No rider found, Refunded in full`,
          rowText.slice(0, 160),
        );
        if (ref === 'E14738') {
          await row.scrollIntoViewIfNeeded();
          await page.screenshot({ path: join(OUT, `customer-orders-no-rider-row-${w}.png`) });
        }
        await context.close();
      }
    }

    // --- A3: the renamed catalogue as a customer reads it ------------------
    console.log('\nPART B - A3 item names on the stall page, as Okezie Okonkwo');
    const [oyeagu] = await get(
      `vendors?name=eq.${encodeURIComponent('Oyeagu Provisions')}&select=id`,
    );
    for (const w of [360, 1280]) {
      const { context, page, errors } = await open(w, okezie.file, `/vendor/${oyeagu.id}`);
      const text = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
      check(
        text.includes('Indomie (carton of 40)') && !/carton\s*·\s*per crate/i.test(text),
        `${w}px: "Indomie (carton of 40)" and no "carton · per crate"`,
      );
      check(
        !/·\s*1kg\s*·|·\s*crate\s*·\s*Indomie/.test(text),
        `${w}px: the "known for" line no longer splits names on their own middle dot`,
        (text.match(/Detergent[^.]{0,60}/) ?? [''])[0],
      );
      const [sw, iw] = await widthOk(page, w);
      check(sw <= iw, `${w}px: no sideways scroll`, `${sw}/${iw}`);
      check(
        errors.length === 0,
        `${w}px: no page or console errors`,
        errors.join(' | ').slice(0, 200),
      );
      await page.screenshot({
        path: join(OUT, `customer-stall-item-names-${w}.png`),
        fullPage: true,
      });
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

console.log(failures ? `\n${failures} check(s) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
