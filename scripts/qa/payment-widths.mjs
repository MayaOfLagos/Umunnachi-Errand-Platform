#!/usr/bin/env node
/**
 * QA harness — the payment screens at the three widths that matter, signed in
 * as a real demo customer with a real cart and a real wallet balance.
 *
 *   node scripts/qa/payment-widths.mjs --base http://localhost:3930
 *   node scripts/qa/payment-widths.mjs --out docs/checkout-build/reports/shots
 *
 * 360 first, then 320 and 430. 360 because that is the phone a customer in
 * Umunnachi is actually holding; 320 because it is where a layout breaks and
 * nothing else catches it; 430 because it is the widest phone.
 *
 * Same shape as Nneka's `customer-widths.mjs`, and for the same reason: the
 * cart is seeded from **real** vendor and menu-item uuids read from the database
 * at run time. A screenshot of invented data would prove nothing about a slice
 * whose whole point is that the server prices the order.
 *
 * The shots that matter here are the payment ones:
 *   wallet              the balance and ledger on real rows, not `data/wallet.ts`
 *   wallet-topup        the drawer that did not exist before this slice
 *   checkout            the payment picker, priced by `customer_price_cart`
 *   checkout-shortfall  a wallet that cannot cover the order, saying by how much
 *   payment-return      where Paystack sends the customer back
 *
 * Console errors and page errors are collected; a page that threw exits
 * non-zero, so a screenshot can never quietly pass.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3930' },
    out: { type: 'string', default: 'docs/checkout-build/reports/shots' },
    state: { type: 'string', default: '.qa/customer-state.json' },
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
const q = (p) =>
  fetch(`${supabaseUrl}/rest/v1/${p}`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  }).then((r) => r.json());

/** An open vendor with three available items, and an expensive one for the shortfall shot. */
async function realCart() {
  const vendors = await q('vendors?select=id,name&status=eq.open&order=name.asc&limit=10');
  for (const v of vendors) {
    const items = await q(
      `menu_items?select=id,name,price_kobo&vendor_id=eq.${v.id}&is_available=is.true&order=price_kobo.desc&limit=3`,
    );
    if (items.length >= 3) return { vendor: v, items };
  }
  throw new Error('no open vendor with three available menu items');
}

const { vendor, items } = await realCart();
console.log(`· cart seeded from ${vendor.name}: ${items.map((i) => i.name).join(', ')}`);

const cartKey = `errand.cart.v1.${vendor.id}`;
const normalCart = JSON.stringify({
  vendorId: vendor.id,
  lines: [
    { menuItemId: items[0].id, qty: 1 },
    { menuItemId: items[1].id, qty: 1, note: 'no pepper' },
  ],
  noteForVendor: 'Please call when you reach the junction.',
  updatedAt: new Date().toISOString(),
});
// Deliberately more than any demo balance, so the wallet is short and has to
// say so rather than letting the customer find out at the Pay button.
const bigCart = JSON.stringify({
  vendorId: vendor.id,
  lines: [{ menuItemId: items[0].id, qty: 30 }],
  updatedAt: new Date().toISOString(),
});

const SHOTS = [
  { name: 'wallet', path: '/wallet', cart: null },
  { name: 'wallet-topup', path: '/wallet', cart: null, click: 'text=Add money' },
  { name: 'checkout-payment', path: `/checkout?vendor=${vendor.id}`, cart: normalCart },
  { name: 'checkout-shortfall', path: `/checkout?vendor=${vendor.id}`, cart: bigCart },
  { name: 'payment-return', path: '/payment/return', cart: null },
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
    viewport: { width, height: width <= 320 ? 760 : 860 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    permissions: [],
  });

  for (const shot of SHOTS) {
    const page = await context.newPage();
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

    await page.goto(`${args.base}/`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    await page.evaluate(
      ([key, value]) => {
        for (const k of Object.keys(localStorage)) {
          if (k.startsWith('errand.cart.v1.')) localStorage.removeItem(k);
        }
        if (value) localStorage.setItem(key, value);
      },
      [cartKey, shot.cart],
    );

    await page.goto(`${args.base}${shot.path}`, { waitUntil: 'load', timeout: 120_000 });
    await page.waitForLoadState('networkidle', { timeout: 25_000 }).catch(() => {});
    // The picker and the summary both fetch after hydration, so networkidle
    // fires before either has its data. Waiting for the skeletons to go is the
    // honest signal; the timeout is a fallback, not the plan.
    await page
      .locator('.animate-pulse')
      .first()
      .waitFor({ state: 'detached', timeout: 20_000 })
      .catch(() => {});
    if (shot.click) {
      await page
        .locator(shot.click)
        .first()
        .click({ timeout: 15_000 })
        .catch(() => {});
      await page.waitForTimeout(800);
    }
    await page.waitForTimeout(500);

    const file = resolve(outDir, `${shot.name}-${width}.png`);
    await page.screenshot({ path: file, fullPage: !shot.click });
    const real = errors.filter((e) => !/favicon|manifest|Download the React DevTools/i.test(e));
    if (real.length) problems.push(`${shot.name}@${width}: ${real.slice(0, 3).join(' | ')}`);
    console.log(`${real.length ? '✗' : '✓'} ${shot.name} @ ${width}  → ${file}`);
    await page.close();
  }
  await context.close();
}

await browser.close();
writeFileSync(
  resolve(outDir, 'README-payment.txt'),
  `Payment screens, ${new Date().toISOString()}\n` +
    `Cart seeded from the live database: ${vendor.name} (${vendor.id})\n` +
    `${items.map((i) => `  ${i.name} — ${i.price_kobo} kobo`).join('\n')}\n` +
    `Widths: ${widths.join(', ')}\n`,
);

if (problems.length) {
  console.error('\n✗ console/page errors:\n' + problems.map((p) => `  ${p}`).join('\n'));
  process.exit(2);
}
console.log('\n✓ no console or page errors');
