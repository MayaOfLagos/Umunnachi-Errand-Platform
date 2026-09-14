#!/usr/bin/env node
/**
 * QA harness — every customer screen in scope, at the widths that matter, as a
 * signed-in customer, with the two assertions the rebuild's gates depend on.
 *
 *   node scripts/qa/customer-shots.mjs --base http://localhost:3000
 *   node scripts/qa/customer-shots.mjs --routes /,/vendor/<id> --widths 360
 *   node scripts/qa/customer-shots.mjs --max-height 2000       # fail if / is taller
 *
 * For each route × width it writes `.qa/customer/<route>-<w>.png`, asserts the
 * page does not scroll sideways (`scrollWidth <= innerWidth`), and prints the
 * page height. Console errors and page errors are collected; any of those, any
 * overflow, or a route that lands on /login makes the run exit non-zero, so a
 * screenshot can never quietly pass.
 *
 * Signs in with the storage state from `scripts/qa/customer-login.mjs`.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3000' },
    out: { type: 'string', default: '.qa/customer' },
    state: { type: 'string', default: '.qa/customer-state.json' },
    routes: { type: 'string', default: '/,/search,/orders,/wallet,/profile' },
    widths: { type: 'string', default: '360,390,768,1280' },
    'max-height': { type: 'string' },
    'fold-height': { type: 'string', default: '780' },
    // A selector to wait for the *disappearance* of before the shot is taken.
    // `networkidle` fires on the document's own requests; a page whose numbers
    // arrive from an RPC after hydration — the cart, checkout — is still all
    // skeleton at that point, and a screenshot of a skeleton proves nothing.
    // Off by default, so every existing invocation behaves exactly as before.
    settle: { type: 'string', default: '' },
    // Put a real cart in localStorage before any route is opened, so /cart and
    // /checkout render the screen a customer with a basket actually sees rather
    // than their empty states. The vendor and the items are read from the
    // database at run time — a screenshot of invented ids would prove nothing
    // about a cart whose whole contract is that prices come from the server —
    // and `{vendor}` in any route is replaced with the seeded vendor's id.
    'seed-cart': { type: 'boolean', default: false },
  },
  strict: true,
});

const statePath = resolve(root, args.state);
if (!existsSync(statePath)) {
  console.error(`✗ no storage state at ${args.state}. Run scripts/qa/customer-login.mjs first.`);
  process.exit(1);
}
const outDir = resolve(root, args.out);
mkdirSync(outDir, { recursive: true });

/**
 * A real open stall with three available items, straight out of the database.
 * Same shape `customer-widths.mjs` writes, because it is the same cart the app
 * reads: `{ menuItemId, qty, note }` and no price anywhere.
 */
async function seedCart() {
  const env = {};
  const envFile = resolve(root, '.env.local');
  if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      if (line.trim().startsWith('#')) continue;
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(
    /\/+$/,
    '',
  );
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY;
  const q = (p) =>
    fetch(`${url}/rest/v1/${p}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    }).then((r) => r.json());

  const vendors = await q('vendors?select=id,name,slug&status=eq.open&order=name.asc&limit=10');
  for (const v of vendors) {
    const items = await q(
      `menu_items?select=id,name,price_kobo&vendor_id=eq.${v.id}&is_available=is.true&order=display_order.asc&limit=3`,
    );
    if (items.length >= 3) return { vendor: v, items };
  }
  throw new Error('no open stall with three available menu items');
}

const seeded = args['seed-cart'] ? await seedCart() : null;
if (seeded) {
  console.log(
    `· cart seeded from ${seeded.vendor.name} (${seeded.vendor.id}): ` +
      seeded.items.map((i) => i.name).join(', '),
  );
}
/** Playwright takes localStorage in the storage state, so no init script is needed. */
const storageState = JSON.parse(readFileSync(statePath, 'utf8'));
if (seeded) {
  const origin = new URL(args.base).origin;
  const entry = {
    name: `errand.cart.v1.${seeded.vendor.id}`,
    value: JSON.stringify({
      vendorId: seeded.vendor.id,
      lines: [
        { menuItemId: seeded.items[0].id, qty: 2 },
        { menuItemId: seeded.items[1].id, qty: 1, note: 'no pepper' },
        { menuItemId: seeded.items[2].id, qty: 1 },
      ],
      noteForVendor: 'Please call when you reach the junction.',
      updatedAt: new Date().toISOString(),
    }),
  };
  storageState.origins ??= [];
  const slot = storageState.origins.find((o) => o.origin === origin);
  if (slot) {
    slot.localStorage = [...(slot.localStorage ?? []).filter((e) => e.name !== entry.name), entry];
  } else {
    storageState.origins.push({ origin, localStorage: [entry] });
  }
}

const routes = args.routes
  .split(',')
  .map((r) => r.trim().replace('{vendor}', seeded?.vendor.id ?? ''))
  .filter(Boolean);
const widths = args.widths
  .split(',')
  .map((w) => Number(w.trim()))
  .filter(Boolean);
const maxHeight = args['max-height'] ? Number(args['max-height']) : null;
const foldHeight = Number(args['fold-height']);

const slug = (route) =>
  route === '/'
    ? 'home'
    : route
        .replace(/^\//, '')
        .normalize('NFD')
        .replace(/[^\x00-\x7f]/g, '')
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/-+$/, '');

const browser = await chromium.launch();
let failures = 0;
const rows = [];

for (const width of widths) {
  const context = await browser.newContext({
    storageState,
    viewport: { width, height: foldHeight },
    deviceScaleFactor: width < 700 ? 2 : 1,
  });
  for (const route of routes) {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    try {
      const response = await page.goto(`${args.base}${route}`, {
        waitUntil: 'load',
        timeout: 120_000,
      });
      // A 404 neither overflows nor logs, and this harness ticked a suspended
      // stall's page at six widths in every phase report (Lot A).
      const httpStatus = response?.status() ?? 0;
      await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
      if (args.settle) {
        await page
          .locator(args.settle)
          .first()
          .waitFor({ state: 'detached', timeout: 20_000 })
          .catch(() => {});
        await page.waitForTimeout(600);
      }
      await page.waitForTimeout(400);
      // The Next.js dev indicator is a fixed badge bottom-left; it is not the app.
      await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {});
      if (new URL(page.url()).pathname.startsWith('/login')) {
        throw new Error('landed on /login — the session was not accepted');
      }
      const m = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        height: document.documentElement.scrollHeight,
      }));
      const file = resolve(outDir, `${slug(route)}-${width}.png`);
      await page.screenshot({ path: file, fullPage: true });

      const problems = [];
      if (httpStatus >= 400) problems.push(`HTTP ${httpStatus}`);
      if (m.scrollWidth > m.innerWidth) problems.push(`overflow ${m.scrollWidth}>${m.innerWidth}`);
      if (maxHeight && width === 360 && route === '/' && m.height > maxHeight) {
        problems.push(`height ${m.height} > ${maxHeight}`);
      }
      // Hydration warnings are console errors in dev, and a hydration mismatch
      // is a bug. Third-party noise (favicon 404s) is not.
      const real = errors.filter((e) => !/favicon|manifest|404/.test(e));
      if (real.length) problems.push(`${real.length} error(s): ${real[0].slice(0, 160)}`);

      rows.push({
        route,
        width,
        height: m.height,
        ok: problems.length === 0,
        note: problems.join('; '),
      });
      if (problems.length) failures += 1;
    } catch (err) {
      rows.push({ route, width, height: null, ok: false, note: err.message.split('\n')[0] });
      failures += 1;
    } finally {
      await page.close();
    }
  }
  await context.close();
}
await browser.close();

for (const r of rows) {
  const h = r.height == null ? '   —' : String(r.height).padStart(5);
  console.log(
    `${r.ok ? '✓' : '✗'} ${String(r.width).padStart(4)}  ${h}px  ${r.route}${r.note ? `   ${r.note}` : ''}`,
  );
}
console.log(`\n${rows.length - failures}/${rows.length} passed → ${args.out}/`);
process.exit(failures ? 1 : 0);
