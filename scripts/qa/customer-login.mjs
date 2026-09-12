#!/usr/bin/env node
/**
 * QA harness — sign in as a seeded demo CUSTOMER and save a Playwright storage
 * state, so `scripts/qa/shot-w.mjs --state .qa/customer-state.json` can
 * screenshot authenticated customer pages.
 *
 *   node scripts/qa/customer-login.mjs                          # verifies against http://localhost:3900
 *   node scripts/qa/customer-login.mjs --base http://localhost:3901
 *   node scripts/qa/customer-login.mjs --no-verify              # just write the state file
 *   node scripts/qa/customer-login.mjs --list                   # who is available, and what state they are in
 *   node scripts/qa/customer-login.mjs --who 2                  # another seeded customer, by index
 *
 * WHY THIS EXISTS, AND WHY IT IS NOT JUST A COPY OF runner-login.mjs
 *
 * `scripts/seed-demo.mjs` gives every rider and every vendor owner a QA email
 * identity, because phone OTP is disabled on the hosted project and those two
 * apps had to be screenshotted. It gives customers a phone and nothing else
 * (seed-demo.mjs:575) — so until now there has been no way at all to open the
 * customer app as a real signed-in customer, and every customer page has only
 * ever been looked at signed out or through the service role.
 *
 * That is the trap `02-GUIDELINES.md` names: the service role bypasses RLS, so
 * a page that works for it can fail for every actual customer. It bit the
 * previous build four times.
 *
 * So this script attaches an email + password to a seeded customer's existing
 * auth user through the GoTrue admin API — the same identity the seed already
 * creates for riders and vendor owners, just added after the fact instead of at
 * seed time. It changes no application data: no profile, no order, no wallet.
 * It is idempotent; run it as often as you like. A `pnpm db:seed:demo --reset`
 * wipes it along with everything else, and then you run it again.
 *
 * CUSTOMER-CREDENTIALS.JSON IS GIT-IGNORED and the password is generated per
 * run, not committed. Nothing here belongs in the repository.
 *
 * Reads `.env.local` at the repo root. Writes `.qa/customer-credentials.json`
 * and `.qa/customer-state.json`.
 *
 * -- Somto, checkout build. Chinaza / Nneka / Ekene / Adanna: this is yours too.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3900' },
    out: { type: 'string', default: '.qa/customer-state.json' },
    creds: { type: 'string', default: '.qa/customer-credentials.json' },
    who: { type: 'string' },
    list: { type: 'boolean', default: false },
    verify: { type: 'boolean', default: true },
  },
  allowNegative: true,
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
const url = env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !anonKey || !serviceKey) {
  console.error(
    '✗ NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY missing (.env.local at the repo root).',
  );
  process.exit(1);
}

const svc = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

async function rest(path) {
  const res = await fetch(`${url}/rest/v1/${path}`, { headers: svc });
  if (!res.ok) throw new Error(`GET ${path} → ${res.status}: ${await res.text()}`);
  return res.json();
}

// --- 1. who can we be? -------------------------------------------------------
// Ranked by how much of the tracking UI they can actually show: a customer with
// a delivery in flight AND a long history exercises every screen at once.
// Resolved from the data, never hard-coded — a reseed moves every id.
const summary = await rest(
  'orders?select=customer_id,status,type,tip_kobo,profiles!orders_customer_id_fkey(display_name,phone)&order=placed_at.desc&limit=2000',
);

const LIVE = new Set([
  'created',
  'vendor_pending',
  'vendor_accepted',
  'preparing',
  'ready_for_pickup',
  'runner_offered',
  'runner_accepted',
  'picked_up',
  'en_route',
]);

const byCustomer = new Map();
for (const o of summary) {
  if (!o.customer_id) continue;
  const c =
    byCustomer.get(o.customer_id) ??
    byCustomer
      .set(o.customer_id, {
        id: o.customer_id,
        name: o.profiles?.display_name ?? '(unknown)',
        phone: o.profiles?.phone ?? null,
        orders: 0,
        live: 0,
        statuses: new Set(),
        errands: 0,
      })
      .get(o.customer_id);
  c.orders += 1;
  c.statuses.add(o.status);
  if (LIVE.has(o.status)) c.live += 1;
  if (o.type === 'custom_errand') c.errands += 1;
}

const ranked = [...byCustomer.values()].sort(
  (a, b) => b.live - a.live || b.statuses.size - a.statuses.size || b.orders - a.orders,
);

if (args.list) {
  ranked
    .slice(0, 12)
    .forEach((c, i) =>
      console.log(
        `${i}  ${c.name.padEnd(22)} ${String(c.orders).padStart(3)} orders · ${c.live} live · ` +
          `${c.errands} errand${c.errands === 1 ? '' : 's'} · ${[...c.statuses].sort().join(', ')}`,
      ),
    );
  process.exit(0);
}

const who = args.who === undefined ? 0 : Number(args.who);
const person = ranked[who];
if (!person) {
  console.error(`✗ no customer at --who ${who}. Run with --list to see them.`);
  process.exit(1);
}

// --- 2. attach a QA email identity to their existing auth user ---------------
const credsPath = resolve(root, args.creds);
const existing = existsSync(credsPath) ? JSON.parse(readFileSync(credsPath, 'utf8')) : null;
const reuse = existing?.id === person.id ? existing : null;

const email =
  reuse?.email ??
  `${person.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}@customer.errand.demo`;
const password = reuse?.password ?? randomBytes(18).toString('base64url');

const patch = await fetch(`${url}/auth/v1/admin/users/${person.id}`, {
  method: 'PUT',
  headers: svc,
  body: JSON.stringify({ email, email_confirm: true, password }),
});
if (!patch.ok) {
  console.error(
    `✗ could not attach a QA identity to ${person.name}: ${patch.status} ${await patch.text()}`,
  );
  process.exit(1);
}

// --- 3. password grant -------------------------------------------------------
const tokenRes = await fetch(`${url}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', apikey: anonKey },
  body: JSON.stringify({ email, password }),
});
const session = await tokenRes.json();
if (!tokenRes.ok || !session.access_token) {
  console.error(
    `✗ sign-in failed (${tokenRes.status}): ${session.error_description ?? session.msg ?? session.error ?? 'unknown'}`,
  );
  process.exit(1);
}

// --- 4. encode the session the way @supabase/ssr stores it -------------------
const projectRef = new URL(url).hostname.split('.')[0];
const cookieName = `sb-${projectRef}-auth-token`;
const MAX_CHUNK = 3180;
const value = 'base64-' + Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');

const cookies = [];
if (encodeURIComponent(value).length <= MAX_CHUNK) {
  cookies.push({ name: cookieName, value });
} else {
  for (let i = 0, n = 0; i < value.length; i += MAX_CHUNK, n++) {
    cookies.push({ name: `${cookieName}.${n}`, value: value.slice(i, i + MAX_CHUNK) });
  }
}

const outPath = resolve(root, args.out);
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(
  outPath,
  JSON.stringify(
    {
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
    },
    null,
    2,
  ),
);

writeFileSync(
  credsPath,
  JSON.stringify(
    {
      id: person.id,
      name: person.name,
      phone: person.phone,
      email,
      password,
      orders: person.orders,
      live_orders: person.live,
      statuses: [...person.statuses].sort(),
      note: 'QA identity of a seeded demo customer. The seed gives customers a phone and no password, and phone OTP is disabled on the project, so this script attaches an email identity to the existing auth user through the GoTrue admin API and signs in with it. No application data is touched. Regenerate with `node scripts/qa/customer-login.mjs`. Git-ignored — never commit it.',
      others: ranked
        .slice(0, 12)
        .filter((c) => c.id !== person.id)
        .map((c) => ({
          id: c.id,
          name: c.name,
          orders: c.orders,
          live_orders: c.live,
          statuses: [...c.statuses].sort(),
        })),
    },
    null,
    2,
  ) + '\n',
);

console.log(
  `✓ signed in as ${person.name} <${email}> → ${args.out} (${cookies.length} cookie${cookies.length === 1 ? '' : 's'})`,
);
console.log(
  `  ${person.orders} orders · ${person.live} live · ${[...person.statuses].sort().join(', ')}`,
);

// --- 5. verify against a running dev server ----------------------------------
if (args.verify) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const context = await browser.newContext({
    storageState: outPath,
    viewport: { width: 360, height: 780 },
  });
  const page = await context.newPage();
  try {
    await page.goto(`${args.base}/orders`, { waitUntil: 'load', timeout: 120_000 });
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
    const u = new URL(page.url());
    if (u.pathname.startsWith('/login')) {
      throw new Error(`landed on ${u.pathname} — the session was not accepted`);
    }
    console.log(`✓ verified: ${args.base}/orders renders signed in (${u.pathname})`);
  } catch (err) {
    const shot = resolve(root, '.qa/customer-login-failure.png');
    await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
    console.error(
      `✗ verification failed: ${err.message}\n  screenshot: ${shot}\n  (use --no-verify to skip; is the dev server up on ${args.base}?)`,
    );
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
