#!/usr/bin/env node
/**
 * QA harness — sign in as the seeded demo vendor owner and save a Playwright
 * storage state, so `scripts/qa/shot.mjs --state .qa/vendor-state.json` can
 * screenshot authenticated vendor pages.
 *
 *   node scripts/qa/vendor-login.mjs                              # verifies against http://localhost:3002
 *   node scripts/qa/vendor-login.mjs --base http://localhost:3201
 *   node scripts/qa/vendor-login.mjs --no-verify                  # just write the state file
 *
 * How it signs in (see docs/vendor-build/08-FINDINGS.md, Obi 19:20): phone auth is
 * disabled on the hosted project, so the demo owner carries a QA-only email identity in
 * `.qa/vendor-credentials.json` (git-ignored; `{ email, password, phone, vendor_id, … }`).
 * We do the GoTrue password grant directly, then encode the session exactly the way
 * `@supabase/ssr` stores it (`sb-<ref>-auth-token` = `base64-` + base64url(JSON), chunked
 * at 3180 chars into `.0`, `.1`, …) and hand those cookies to Playwright. The real `/login`
 * page stays on phone OTP; this script never touches it. When phone auth is enabled and a
 * test OTP exists, add a `--otp` path that drives the form instead.
 *
 * Reads `.env.local` at the repo root for NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY.
 * Writes `.qa/vendor-state.json`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3002' },
    creds: { type: 'string', default: '.qa/vendor-credentials.json' },
    out: { type: 'string', default: '.qa/vendor-state.json' },
    verify: { type: 'boolean', default: true },
  },
  allowNegative: true,
  strict: true,
});

// --- env -------------------------------------------------------------------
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
    `✗ No credentials at ${credsPath}. Ask main for .qa/vendor-credentials.json (Obi wrote it).`,
  );
  process.exit(1);
}
const creds = JSON.parse(readFileSync(credsPath, 'utf8'));
if (!creds.email || !creds.password) {
  console.error('✗ vendor-credentials.json needs { email, password }.');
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
  // base64url survives encodeURIComponent unchanged, so plain slicing is exact.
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
  `✓ signed in as ${creds.email} (${creds.vendor_name ?? 'vendor'}) → ${args.out} (${cookies.length} cookie${cookies.length === 1 ? '' : 's'})`,
);

// --- 3. verify against a running dev server ----------------------------------
if (args.verify) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const context = await browser.newContext({
    storageState: outPath,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  try {
    await page.goto(`${args.base}/`, { waitUntil: 'networkidle', timeout: 90_000 });
    const url = new URL(page.url());
    if (url.pathname.startsWith('/login') || url.pathname.startsWith('/unauthorized')) {
      throw new Error(`landed on ${url.pathname} — the session was not accepted`);
    }
    console.log(`✓ verified: ${args.base}/ renders signed in (${url.pathname})`);
  } catch (err) {
    const shot = resolve(root, '.qa/vendor-login-failure.png');
    await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
    console.error(
      `✗ verification failed: ${err.message}\n  screenshot: ${shot}\n  (use --no-verify to skip; is the dev server up on ${args.base}?)`,
    );
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
