#!/usr/bin/env node
/**
 * QA harness — sign in as a seeded demo customer and save a Playwright storage
 * state, so `scripts/qa/shot-w.mjs --state .qa/customer-state.json` can
 * screenshot authenticated customer pages.
 *
 *   node scripts/qa/customer-login.mjs --base http://localhost:3910
 *   node scripts/qa/customer-login.mjs --no-verify      # just write the state file
 *   node scripts/qa/customer-login.mjs --list           # the seeded customers
 *   node scripts/qa/customer-login.mjs --who 2
 *
 * Same mechanism as `runner-login.mjs` and `vendor-login.mjs`: GoTrue password
 * grant, the session encoded the way `@supabase/ssr` stores it
 * (`sb-<ref>-auth-token` = `base64-` + base64url(JSON), chunked at 3180 chars
 * into `.0`, `.1`, …), handed to Playwright as cookies. The real `/login` page
 * stays on phone OTP; this script never touches it.
 *
 * ONE DIFFERENCE, AND IT IS WORTH KNOWING. The seed gives every rider and every
 * vendor owner a QA email + password (`scripts/seed-demo.mjs`, the `createUser`
 * calls), and writes them to `.qa/*-credentials.json`. **Customers get neither**
 * — they are created with `{ phone, phone_confirm: true }` and nothing else — so
 * there is no seeded credential to read and phone OTP is disabled on this
 * project. This script therefore sets a password on the chosen customer's
 * existing phone identity through the admin API and does a phone+password
 * grant. It adds no identity, writes no email, and touches no business data;
 * the only change to the shared project is a password on one demo auth user.
 *
 * SUPERVISOR: the cleaner fix is one line in the seed — give demo customers the
 * same QA email + password riders and vendors already get, and write them to
 * `.qa/customer-credentials.json`. Every agent on the customer app needs a
 * signed-in browser and will otherwise each write this script. Raised in
 * `05-REQUESTS.md`.
 *
 * Reads `.env.local` at the repo root. Writes `.qa/customer-state.json`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { randomBytes } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3910' },
    out: { type: 'string', default: '.qa/customer-state.json' },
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
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    out[m[1]] = m[2].replace(/^["']|["']$/g, '');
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

// --- 1. the seeded customers -------------------------------------------------
const usersRes = await admin('/auth/v1/admin/users?per_page=200');
const usersBody = await usersRes.json();
if (!usersRes.ok) {
  console.error(`✗ could not list users (${usersRes.status}): ${JSON.stringify(usersBody)}`);
  process.exit(1);
}

const customers = (usersBody.users ?? [])
  .filter((u) => u.user_metadata?.role === 'customer' && u.phone)
  .sort((a, b) => (a.user_metadata?.display_name ?? '').localeCompare(b.user_metadata?.display_name ?? ''));

if (customers.length === 0) {
  console.error('✗ no seeded customer found. Has `pnpm db:seed:demo` been run against this project?');
  process.exit(1);
}

if (args.list) {
  customers.forEach((c, i) =>
    console.log(`${i}  ${c.user_metadata?.display_name ?? '(no name)'}  ${c.phone}  ${c.id}`),
  );
  process.exit(0);
}

const who = args.who === undefined ? 0 : Number(args.who);
const customer = customers[who];
if (!customer) {
  console.error(`✗ no customer at --who ${who}. Run with --list to see them.`);
  process.exit(1);
}

// --- 2. a throwaway password on the existing phone identity -------------------
const password = randomBytes(18).toString('base64url');
const setRes = await admin(`/auth/v1/admin/users/${customer.id}`, {
  method: 'PUT',
  body: JSON.stringify({ password }),
});
if (!setRes.ok) {
  console.error(`✗ could not set a QA password (${setRes.status}): ${await setRes.text()}`);
  process.exit(1);
}

// --- 3. password grant -------------------------------------------------------
const tokenRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', apikey: anonKey },
  body: JSON.stringify({ phone: customer.phone, password }),
});
const session = await tokenRes.json();
if (!tokenRes.ok || !session.access_token) {
  console.error(
    `✗ sign-in failed (${tokenRes.status}): ${session.error_description ?? session.msg ?? session.error ?? 'unknown'}`,
  );
  process.exit(1);
}

// --- 4. encode the session the way @supabase/ssr does ------------------------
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

const outPath = resolve(root, args.out);
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(state, null, 2));
console.log(
  `✓ signed in as ${customer.user_metadata?.display_name ?? customer.id} (${customer.phone}) → ${args.out} (${cookies.length} cookie${cookies.length === 1 ? '' : 's'})`,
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
    await page.goto(`${args.base}/errand/new`, { waitUntil: 'load', timeout: 120_000 });
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
    const url = new URL(page.url());
    if (url.pathname.startsWith('/login')) {
      throw new Error(`landed on ${url.pathname} — the session was not accepted`);
    }
    console.log(`✓ verified: ${args.base}/errand/new renders signed in (${url.pathname})`);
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
