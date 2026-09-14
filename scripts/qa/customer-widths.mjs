#!/usr/bin/env node
/**
 * QA harness — the cart and address screens at the three widths that matter,
 * with a real cart in localStorage.
 *
 *   node scripts/qa/customer-widths.mjs --base http://localhost:3910
 *   node scripts/qa/customer-widths.mjs --out docs/checkout-build/reports/shots
 *
 * 360 first, then 320 and 430. 360 because that is what a customer in Umunnachi
 * is actually holding; 320 because it is where a layout breaks and nothing else
 * catches it; 430 because it is the widest phone.
 *
 * The cart is seeded with **real** vendor and menu-item uuids read from the
 * database at run time, not with fixtures — the whole point of the cart slice is
 * that prices come from `menu_items` and never from localStorage, and a
 * screenshot of invented data would prove nothing about that. Pass `--cart` to
 * override the ids.
 *
 * Console errors and page errors are collected and reported; a page that threw
 * exits non-zero, so a screenshot can never quietly pass.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3910' },
    out: { type: 'string', default: 'docs/checkout-build/reports/shots' },
    state: { type: 'string', default: '.qa/customer-state.json' },
    cart: { type: 'string' },
    widths: { type: 'string', default: '360,320,430' },
  },
  strict: true,
});

function loadEnv(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (line.trim().startsWith('#')) continue;
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
const env = { ...loadEnv(resolve(root, '.env.local')), ...process.env };
const supabaseUrl = (env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

/** A real open vendor with at least three available items, from the database. */
async function realCart() {
  if (args.cart) return JSON.parse(readFileSync(resolve(root, args.cart), 'utf8'));
  const q = (p) =>
    fetch(`${supabaseUrl}/rest/v1/${p}`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    }).then((r) => r.json());

  const vendors = await q('vendors?select=id,name,slug&status=eq.open&order=name.asc&limit=10');
  for (const v of vendors) {
    const items = await q(
      `menu_items?select=id,name,price_kobo&vendor_id=eq.${v.id}&is_available=is.true&order=display_order.asc&limit=3`,
    );
    if (items.length >= 3) return { vendor: v, items };
  }
  throw new Error('no open vendor with three available menu items');
}

const { vendor, items } = await realCart();
console.log(`· cart seeded from ${vendor.name}: ${items.map((i) => i.name).join(', ')}`);

const cartValue = JSON.stringify({
  vendorId: vendor.id,
  lines: [
    { menuItemId: items[0].id, qty: 2 },
    { menuItemId: items[1].id, qty: 1, note: 'no pepper' },
    { menuItemId: items[2].id, qty: 1 },
  ],
  noteForVendor: 'Please call when you reach the junction.',
  updatedAt: new Date().toISOString(),
});

// Checkout reads the stall off the query string and shows "There is no cart to
// check out" without one, so these two used to be two more copies of that empty
// state and the Change click never found a button (05-FINDINGS, Phase 3 #6).
const SHOTS = [
  { name: 'cart', path: `/cart?vendor=${vendor.id}`, cart: true },
  { name: 'cart-empty', path: '/cart', cart: false },
  { name: 'checkout', path: `/checkout?vendor=${vendor.id}`, cart: true },
  {
    name: 'checkout-address-drawer',
    path: `/checkout?vendor=${vendor.id}`,
    cart: true,
    click: 'text=Change',
  },
  { name: 'addresses', path: '/profile/addresses', cart: false },
  {
    name: 'address-form',
    path: '/profile/addresses',
    cart: false,
    click: 'text=/Add an address|Add another address/',
  },
];

const outDir = resolve(root, args.out);
mkdirSync(outDir, { recursive: true });
const widths = args.widths.split(',').map((w) => Number(w.trim()));
const statePath = resolve(root, args.state);
if (!existsSync(statePath)) {
  console.error(`✗ no session at ${args.state}. Run scripts/qa/customer-login.mjs first.`);
  process.exit(1);
}

const browser = await chromium.launch();
const problems = [];

for (const width of widths) {
  const context = await browser.newContext({
    storageState: statePath,
    viewport: { width, height: width <= 320 ? 720 : 800 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    // The address form offers GPS. Granting it would make a screenshot depend
    // on where the CI machine thinks it is; denying it exercises the fallback
    // the form is actually designed around, which is the interesting path.
    permissions: [],
  });

  for (const shot of SHOTS) {
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

    // localStorage is per origin, so it has to be written after a navigation to
    // the origin and before the page that reads it renders.
    await page.goto(`${args.base}/`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.evaluate(
      ([key, value, wanted]) => {
        for (const k of Object.keys(localStorage)) {
          if (k.startsWith('errand.cart.v1.')) localStorage.removeItem(k);
        }
        if (wanted) localStorage.setItem(key, value);
      },
      [`errand.cart.v1.${vendor.id}`, cartValue, shot.cart],
    );

    await page.goto(`${args.base}${shot.path}`, { waitUntil: 'load', timeout: 120_000 });
    await page.waitForLoadState('networkidle', { timeout: 25_000 }).catch(() => {});
    // The address picker reads its RPCs after hydration, so networkidle fires
    // before the section has its data. Waiting for the skeleton to go is the
    // honest signal; the timeout is a fallback, not the plan.
    await page
      .locator('.animate-pulse')
      .first()
      .waitFor({ state: 'detached', timeout: 15_000 })
      .catch(() => {});
    if (shot.click) {
      await page
        .locator(shot.click)
        .first()
        .click({ timeout: 15_000 })
        .catch(() => {});
      await page.waitForTimeout(700);
    }
    await page.waitForTimeout(500);

    // Viewport, not fullPage. This app's calls to action are `position: fixed`
    // — the checkout bar, the cart bar, the bottom nav — and a fullPage capture
    // stamps those wherever the viewport happened to be, straight across the
    // content underneath. The result looks like a layout bug that is not there
    // and hides the panel it lands on. A viewport frame is what a customer
    // actually sees; long pages get a second frame at the bottom.
    const file = resolve(outDir, `${shot.name}-${width}.png`);
    await page.screenshot({ path: file });

    const scrollable = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight > 80,
    );
    if (scrollable && !shot.click) {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(400);
      await page.screenshot({ path: resolve(outDir, `${shot.name}-${width}-bottom.png`) });
    }
    const real = errors.filter((e) => !/favicon|manifest|Download the React DevTools/i.test(e));
    if (real.length) problems.push(`${shot.name}@${width}: ${real.slice(0, 3).join(' | ')}`);
    console.log(`${real.length ? '✗' : '✓'} ${shot.name} @ ${width}  → ${file}`);
    await page.close();
  }
  await context.close();
}

await browser.close();
writeFileSync(
  resolve(outDir, 'README.txt'),
  `Cart and address screens, ${new Date().toISOString()}\n` +
    `Cart seeded from the live database: ${vendor.name} (${vendor.id})\n` +
    `${items.map((i) => `  ${i.name} — ${i.price_kobo} kobo`).join('\n')}\n` +
    `Widths: ${widths.join(', ')}\n`,
);

if (problems.length) {
  console.error('\n✗ console/page errors:\n' + problems.map((p) => `  ${p}`).join('\n'));
  process.exit(2);
}
console.log('\n✓ no console or page errors');
