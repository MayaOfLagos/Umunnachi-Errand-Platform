#!/usr/bin/env node
/**
 * QA harness — sign in as the seeded demo runner and save a Playwright storage
 * state, so `scripts/qa/shot.mjs --state .qa/runner-state.json` can screenshot
 * authenticated runner pages.
 *
 *   node scripts/qa/runner-login.mjs                              # verifies against http://localhost:3401
 *   node scripts/qa/runner-login.mjs --base http://localhost:3403
 *   node scripts/qa/runner-login.mjs --no-verify                  # just write the state file
 *   node scripts/qa/runner-login.mjs --who 5                      # another seeded rider, by index in `others`
 *
 * Same mechanism as scripts/qa/vendor-login.mjs, and for the same reason: phone
 * auth is disabled on the hosted project, so every seeded rider carries a
 * QA-only email identity in `.qa/runner-credentials.json` (git-ignored). We do
 * the GoTrue password grant directly, encode the session the way
 * `@supabase/ssr` stores it (`sb-<ref>-auth-token` = `base64-` +
 * base64url(JSON), chunked at 3180 chars into `.0`, `.1`, …) and hand those
 * cookies to Playwright. The real `/login` page stays on phone OTP; this script
 * never touches it.
 *
 * `--who` picks a rider by index into the credentials file's `others` array, so
 * you can screenshot the suspended one, the one with no bank account, or the one
 * mid-KYC without re-seeding. `node scripts/qa/runner-login.mjs --list` prints
 * them with the state each is in.
 *
 * Reads `.env.local` at the repo root. Writes `.qa/runner-state.json`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3401' },
    creds: { type: 'string', default: '.qa/runner-credentials.json' },
    out: { type: 'string', default: '.qa/runner-state.json' },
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
const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!supabaseUrl || !anonKey) {
  console.error(
    '✗ NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY missing (.env.local at the repo root).',
  );
  process.exit(1);
}

const credsPath = resolve(root, args.creds);
if (!existsSync(credsPath)) {
  console.error(
    `✗ No credentials at ${credsPath}. Ask main for .qa/runner-credentials.json (the seed writes it).`,
  );
  process.exit(1);
}
const file = JSON.parse(readFileSync(credsPath, 'utf8'));

if (args.list) {
  console.log(`0  ${file.runner_name}  ${file.email}  (the demo rider)`);
  (file.others ?? []).forEach((r, i) => console.log(`${i + 1}  ${r.name}  ${r.email}  ${r.state}`));
  process.exit(0);
}

const who = args.who === undefined ? 0 : Number(args.who);
const creds = who === 0 ? file : (file.others ?? [])[who - 1];
if (!creds?.email || !creds?.password) {
  console.error(`✗ no rider at --who ${who}. Run with --list to see them.`);
  process.exit(1);
}

// --- 1. password grant -------------------------------------------------------
const tokenRes = await fetch(
  `${supabaseUrl.replace(/\/+$/, '')}/auth/v1/token?grant_type=password`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey },
    body: JSON.stringify({ email: creds.email, password: creds.password }),
  },
);
const session = await tokenRes.json();
if (!tokenRes.ok || !session.access_token) {
  console.error(
    `✗ sign-in failed (${tokenRes.status}): ${session.error_description ?? session.msg ?? session.error ?? 'unknown'}`,
  );
  process.exit(1);
}

// --- 2. encode the session the way @supabase/ssr does ------------------------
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
  `✓ signed in as ${creds.email} (${creds.runner_name ?? creds.name}) → ${args.out} (${cookies.length} cookie${cookies.length === 1 ? '' : 's'})`,
);
if (who === 0) {
  console.log(
    `  live offer on ${file.live_offer_order_ref}, expires ${file.live_offer_expires_at} · delivery OTP ${file.delivery_otp}`,
  );
}

// --- 3. verify against a running dev server ----------------------------------
if (args.verify) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const context = await browser.newContext({
    storageState: outPath,
    viewport: { width: 360, height: 780 },
  });
  const page = await context.newPage();
  try {
    await page.goto(`${args.base}/`, { waitUntil: 'load', timeout: 120_000 });
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
    const url = new URL(page.url());
    if (url.pathname.startsWith('/login') || url.pathname.startsWith('/unauthorized')) {
      throw new Error(`landed on ${url.pathname} — the session was not accepted`);
    }
    console.log(`✓ verified: ${args.base}/ renders signed in (${url.pathname})`);
  } catch (err) {
    const shot = resolve(root, '.qa/runner-login-failure.png');
    await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
    console.error(
      `✗ verification failed: ${err.message}\n  screenshot: ${shot}\n  (use --no-verify to skip; is the dev server up on ${args.base}?)`,
    );
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
