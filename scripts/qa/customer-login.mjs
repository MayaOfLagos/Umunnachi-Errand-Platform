#!/usr/bin/env node
/**
 * QA harness — sign in as a seeded demo customer and save a Playwright storage
 * state, so `scripts/qa/shot.mjs --state .qa/customer-state.json` can
 * screenshot authenticated customer pages.
 *
 *   node scripts/qa/customer-login.mjs --base http://localhost:3910
 *   node scripts/qa/customer-login.mjs --no-verify        # just write the state file
 *   node scripts/qa/customer-login.mjs --who 1            # a second demo customer
 *
 * Same mechanism as `runner-login.mjs` and `vendor-login.mjs`, for the same
 * reason: phone auth is disabled on the hosted project, so `/login`'s real OTP
 * flow cannot be driven from a script. Those two work because the seed gives
 * every rider and vendor owner a QA-only email identity.
 *
 * **Customers do not have one.** `scripts/seed-demo.mjs:575` creates them with
 * `{ phone, phone_confirm }` and nothing else, so there is no password to grant
 * against. So this script attaches one, through the GoTrue admin API, to the
 * one or two demo customers it is asked for — idempotently, and only to users
 * the seed marked `user_metadata.demo`. It refuses to touch anybody else.
 *
 * That is a write to `auth.users` on the shared dev project, which is why it is
 * spelled out here rather than buried: it adds an email and a password to a
 * seeded demo customer and changes nothing else. `pnpm db:seed:demo --reset`
 * recreates them from scratch anyway. Do not point this at production.
 *
 * The credentials it mints are written to `.qa/customer-credentials.json`
 * (git-ignored) so a second run reuses them rather than rotating the password
 * out from under a state file somebody else is holding.
 *
 * Reads `.env.local` at the repo root. Writes `.qa/customer-credentials.json`
 * and `.qa/customer-state.json`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3910' },
    out: { type: 'string', default: '.qa/customer-state.json' },
    creds: { type: 'string', default: '.qa/customer-credentials.json' },
    who: { type: 'string', default: '0' },
    list: { type: 'boolean', default: false },
    verify: { type: 'boolean', default: true },
  },
  allowNegative: true,
  strict: true,
});

const QA_EMAIL_DOMAIN = 'customer.errand.demo';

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
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !anonKey || !serviceKey) {
  console.error(
    '✗ NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY missing (.env.local at the repo root).',
  );
  process.exit(1);
}

const admin = (path, init = {}) =>
  fetch(`${supabaseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      ...(init.headers ?? {}),
    },
  });

const rest = (path) =>
  fetch(`${supabaseUrl}/rest/v1/${path}`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });

/** Seeded demo customers, oldest first, so `--who` is stable between runs. */
async function demoCustomers() {
  const res = await rest(
    'user_roles?select=user_id,profiles!inner(id,display_name,phone,created_at)&role=eq.customer&order=user_id.asc&limit=200',
  );
  if (!res.ok) {
    console.error(`✗ could not list customers (${res.status}): ${await res.text()}`);
    process.exit(1);
  }
  return (await res.json()).map((r) => ({
    id: r.user_id,
    name: r.profiles?.display_name ?? 'Customer',
    phone: r.profiles?.phone ?? null,
  }));
}

const customers = await demoCustomers();
if (customers.length === 0) {
  console.error('✗ no seeded customers found. Ask the supervisor to run `pnpm db:seed:demo`.');
  process.exit(1);
}

if (args.list) {
  customers.forEach((c, i) => console.log(`${i}  ${c.name}  ${c.phone ?? '(no phone)'}  ${c.id}`));
  process.exit(0);
}

// `--who` takes an index (stable, ordered by user_id), a uuid, or a fragment of
// a name. The index alone was not enough: the states this app has to be seen in
// belong to particular customers -- the one order still awaiting payment and
// the one delivery in flight are each on exactly one account -- and counting to
// them changes every reseed. -- Somto
function pick(wanted) {
  if (/^\d+$/.test(wanted)) return customers[Number(wanted)];
  const lower = wanted.toLowerCase();
  return (
    customers.find((c) => c.id === wanted) ??
    customers.find((c) => c.name.toLowerCase() === lower) ??
    customers.find((c) => c.name.toLowerCase().includes(lower))
  );
}

const target = pick(args.who);
if (!target) {
  console.error(`✗ no customer matching --who ${args.who}. Run with --list to see them.`);
  process.exit(1);
}

// --- 1. reuse or mint a QA email identity for this customer ------------------
const credsPath = resolve(root, args.creds);
const store = existsSync(credsPath)
  ? JSON.parse(readFileSync(credsPath, 'utf8'))
  : { customers: {} };
store.customers ??= {};

let creds = store.customers[target.id];
if (!creds) {
  // Only ever a user the seed marked as demo. A typo in --who must not be able
  // to reset a real person's password.
  const userRes = await admin(`/auth/v1/admin/users/${target.id}`);
  const user = await userRes.json();
  if (!userRes.ok) {
    console.error(`✗ could not read the user (${userRes.status}): ${JSON.stringify(user)}`);
    process.exit(1);
  }
  if (user.user_metadata?.demo !== true) {
    console.error(
      `✗ ${target.id} is not a seeded demo user (user_metadata.demo is not true). Refusing to touch it.`,
    );
    process.exit(1);
  }

  creds = {
    id: target.id,
    name: target.name,
    phone: target.phone,
    // Keyed on the customer's own id, not on their position in the list: two
    // customers minted at different times used to collide on one address
    // whenever the index moved under them. -- Somto
    email: `qa-customer-${target.id.slice(0, 8)}@${QA_EMAIL_DOMAIN}`,
    password: randomBytes(9).toString('base64url'),
  };
  const patch = await admin(`/auth/v1/admin/users/${target.id}`, {
    method: 'PUT',
    body: JSON.stringify({ email: creds.email, email_confirm: true, password: creds.password }),
  });
  if (!patch.ok) {
    console.error(`✗ could not attach a QA identity (${patch.status}): ${await patch.text()}`);
    process.exit(1);
  }
  store.customers[target.id] = creds;
  mkdirSync(dirname(credsPath), { recursive: true });
  writeFileSync(credsPath, JSON.stringify(store, null, 2));
  console.log(`• attached a QA email identity to ${creds.name} → ${args.creds}`);
}

// --- 2. password grant -------------------------------------------------------
const tokenRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', apikey: anonKey },
  body: JSON.stringify({ email: creds.email, password: creds.password }),
});
const session = await tokenRes.json();
if (!tokenRes.ok || !session.access_token) {
  console.error(
    `✗ sign-in failed (${tokenRes.status}): ${session.error_description ?? session.msg ?? session.error ?? 'unknown'}`,
  );
  process.exit(1);
}

// --- 3. encode the session the way @supabase/ssr does ------------------------
const projectRef = new URL(supabaseUrl).hostname.split('.')[0];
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
console.log(
  `✓ signed in as ${creds.name} <${creds.email}> → ${args.out} (${cookies.length} cookie${cookies.length === 1 ? '' : 's'})`,
);
console.log(`  customer id ${creds.id}`);

// --- 4. verify against a running dev server ----------------------------------
if (args.verify) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const context = await browser.newContext({
    storageState: outPath,
    viewport: { width: 360, height: 780 },
  });
  const page = await context.newPage();
  try {
    await page.goto(`${args.base}/profile`, { waitUntil: 'load', timeout: 120_000 });
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
    const url = new URL(page.url());
    if (url.pathname.startsWith('/login')) {
      throw new Error('landed on /login — the session was not accepted');
    }
    console.log(`✓ verified: ${args.base}/profile renders signed in`);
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
