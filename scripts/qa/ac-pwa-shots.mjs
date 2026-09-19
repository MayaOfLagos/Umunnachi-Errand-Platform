#!/usr/bin/env node
/**
 * Admin-control build, PWA-Apps — the settings-driven screens, both ways.
 *
 *   node scripts/qa/ac-pwa-shots.mjs --app customer --base http://localhost:3084
 *   node scripts/qa/ac-pwa-shots.mjs --app vendor   --base http://localhost:3085
 *   node scripts/qa/ac-pwa-shots.mjs --app runner   --base http://localhost:3086
 *
 * Every screen this build changed is rendered at 360 and 1280 and written to
 * `docs/admin-control-build/reports/pwa/`. Where a screen is driven by a
 * setting, the QA admin moves the setting through `admin_update_setting`, the
 * page is re-rendered, and the setting is put back in a `finally` — so each of
 * those screens is proved BOTH ways rather than photographed once in the state
 * it happened to be in.
 *
 * THE WIDTH CHECK COMPARES WITH THE VIEWPORT WE SET, never `window.innerWidth`:
 * under mobile emulation the layout viewport grows to fit overflowing content,
 * so `scrollWidth <= innerWidth` can never fail (the contract's harness note).
 *
 * Sessions are minted without touching anybody's password: the GoTrue admin API
 * generates a magic-link token for a demo user's existing QA email and
 * `/auth/v1/verify` exchanges it for a session, which is written into a
 * Playwright storage state. Nothing here places an order, changes a plan, or
 * leaves a setting moved.
 *
 * Exit 0 when every check passes.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: { base: { type: 'string' }, app: { type: 'string' } },
  strict: true,
});
if (!args.base || !args.app) {
  console.error('usage: --app customer|vendor|runner --base http://localhost:PORT');
  process.exit(2);
}

const OUT = join(root, 'docs/admin-control-build/reports/pwa');
mkdirSync(OUT, { recursive: true });
const SCRATCH = join(root, '.qa/ac-pwa');
mkdirSync(SCRATCH, { recursive: true });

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

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  — ' + detail : ''}`);
  if (!ok) failures++;
};

// --------------------------------------------------------------------------
// The admin moves a setting, and always puts it back
// --------------------------------------------------------------------------
const admin = JSON.parse(readFileSync(join(root, '.qa/credentials.json'), 'utf8'));
async function signIn(email, password) {
  const r = await fetch(`${U}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error(`sign-in failed for ${email}`);
  return j.access_token;
}
const adminToken = await signIn(admin.email, admin.password);

async function readSetting(key) {
  const r = await fetch(`${U}/rest/v1/admin_settings?key=eq.${key}&select=value`, { headers: svc });
  const [row] = await r.json();
  return row?.value;
}

/** `admin_update_setting` as the QA admin — the same path the admin app uses. */
async function setSetting(key, value) {
  const r = await fetch(`${U}/rest/v1/rpc/admin_update_setting`, {
    method: 'POST',
    headers: {
      apikey: ANON,
      authorization: `Bearer ${adminToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ _key: key, _value: value, _note: 'admin-control PWA proof' }),
  });
  const body = await r.json().catch(() => null);
  if (r.status >= 400) throw new Error(`${key}: ${JSON.stringify(body).slice(0, 200)}`);
  return body;
}

/** Move a setting, run `fn`, put the old value back whatever happens. */
async function withSetting(key, value, fn) {
  const before = await readSetting(key);
  await setSetting(key, value);
  try {
    return await fn();
  } finally {
    // A JSON null cannot clear a key over REST (DB-2 findings): send `""`.
    await setSetting(key, before === null || before === undefined ? '' : before);
    const after = await readSetting(key);
    check(
      JSON.stringify(after) === JSON.stringify(before),
      `${key} put back`,
      `${JSON.stringify(before)}`,
    );
  }
}

// --------------------------------------------------------------------------
// Sessions
// --------------------------------------------------------------------------
async function sessionFor(userId, label) {
  const u = await (await fetch(`${U}/auth/v1/admin/users/${userId}`, { headers: svc })).json();
  if (u.user_metadata?.demo !== true || !u.email) {
    throw new Error(`${userId} is not a demo user with a QA email`);
  }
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
  const file = join(SCRATCH, `${label}.json`);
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
  return file;
}

// --------------------------------------------------------------------------
// The browser
// --------------------------------------------------------------------------
const HIDE_DEV = 'nextjs-portal { display: none !important; }';
const VIEWPORTS = { 360: { width: 360, height: 820 }, 1280: { width: 1280, height: 900 } };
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
  if (new URL(page.url()).pathname.startsWith('/login')) {
    throw new Error(`landed on /login for ${path}`);
  }
  await page.addStyleTag({ content: HIDE_DEV }).catch(() => {});
  await page.waitForTimeout(800);
  return { context, page, errors };
}

/** scrollWidth against the viewport WE set — see the header. */
async function noSidewaysScroll(page, viewport, label) {
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  check(sw <= viewport, `${viewport}px: ${label} does not scroll sideways`, `${sw}/${viewport}`);
}

/**
 * One screen at both widths: screenshot, width check, console check, and
 * `assert(text)` against the rendered page text.
 */
async function shoot(statePath, path, name, assert = () => {}) {
  for (const w of [360, 1280]) {
    const { context, page, errors } = await open(w, statePath, path);
    try {
      const text = await page.evaluate(() => document.body.innerText);
      await page.screenshot({ path: join(OUT, `${name}-${w}.png`), fullPage: true });
      await noSidewaysScroll(page, w, name);
      check(
        errors.length === 0,
        `${w}px: ${name} has no page or console errors`,
        errors.join(' | ').slice(0, 200),
      );
      await assert(text, page, w);
    } finally {
      await context.close();
    }
  }
}

const has = (text, s) => text.toLowerCase().includes(s.toLowerCase());

try {
  // ------------------------------------------------------------------ customer
  if (args.app === 'customer') {
    // A customer whose own referral was CREDITED — so `invited-by` can be read
    // against `reward_paid_kobo` rather than against today's setting.
    const invitee = '42db89c3-63ef-4b48-a47c-9b3a824570b4';
    const state = await sessionFor(invitee, 'customer-credited-invitee');
    // Nkechi Carecheck, who holds the cancelled order E15136.
    const cancelledCustomer = '8d0689be-91f9-43a7-915b-0da0de62e670';
    const cancelledState = await sessionFor(cancelledCustomer, 'customer-cancelled');
    const cancelledOrderId = '734f6806-6b9f-4065-8773-2ebaabff83f4';

    console.log('\nW1 — the profile with the programme ON');
    await shoot(state, '/profile', 'customer-profile-referral-on', (t) => {
      check(has(t, 'Invite a friend'), 'the share card is drawn');
      check(has(t, 'Invited by'), 'the invitation line is drawn');
      check(
        has(t, '500') && has(t, 'landed in your wallet'),
        'invited-by names what was PAID (reward_paid_kobo), not today’s setting',
      );
    });

    console.log('\nW1 — the same profile with referral.enabled OFF');
    await withSetting('referral.enabled', false, async () => {
      await shoot(state, '/profile', 'customer-profile-referral-off', (t) => {
        check(!has(t, 'Invite a friend'), 'the share card is gone');
        check(!has(t, 'Got a friend'), 'the code entry is gone');
        check(has(t, 'Invited by'), 'the invitation already held is still shown');
      });
    });

    console.log('\nW2, W9 — support with no email set (support.email is empty)');
    await shoot(state, '/support', 'customer-support-no-email', (t) => {
      check(!has(t, 'Email us'), 'no email row while support.email is empty');
      check(has(t, 'ops team responds'), 'support.response_time_text is on the page');
      check(has(t, 'rider has already shopped'), 'W9: the bought-errand cancel answer is there');
    });

    console.log('\nW2 — the same page with support.email set');
    await withSetting('support.email', 'qa-ops@example.test', async () => {
      await shoot(state, '/support', 'customer-support-email-set', (t) => {
        check(has(t, 'Email us'), 'the email row is drawn');
        check(has(t, 'qa-ops@example.test'), 'it shows the address the admin set');
      });
    });

    console.log('\nW2 — the response-time promise cleared');
    await withSetting('support.response_time_text', '', async () => {
      await shoot(state, '/support', 'customer-support-no-promise', (t) => {
        check(!has(t, 'ops team responds'), 'the promise is gone, not replaced');
      });
    });

    console.log('\nW3 — home with features.diaspora_mode on, then off');
    await shoot(state, '/', 'customer-home-diaspora-on', (t) => {
      check(has(t, 'Send an errand home'), 'the diaspora row is drawn');
    });
    await withSetting('features.diaspora_mode', false, async () => {
      await shoot(state, '/', 'customer-home-diaspora-off', (t) => {
        check(!has(t, 'Send an errand home'), 'the diaspora row is gone');
      });
      await shoot(state, '/profile', 'customer-profile-diaspora-off', (t) => {
        check(!has(t, 'Send an errand home'), 'the profile row is gone too');
      });
    });

    console.log('\nW7 — the top-up quick amounts');
    const openTopUp = async (_t, page) => {
      const btn = page.getByRole('button', { name: /add money/i }).first();
      await btn.click({ timeout: 20_000 }).catch(() => {});
      // The chips are fetched when the drawer opens, so give the read time to
      // land before reading the drawer — a screenshot at 1.2s caught it empty.
      await page.waitForTimeout(3000);
    };
    await shoot(state, '/wallet', 'customer-wallet-topup-presets', async (t, page, w) => {
      await openTopUp(t, page);
      const drawer = await page.evaluate(() => document.body.innerText);
      check(
        /₦.?1,000/.test(drawer) && /₦.?10,000/.test(drawer),
        `${w}px: the chips are payments.topup_presets_kobo`,
        drawer.replace(/\s+/g, ' ').slice(0, 160),
      );
      await page.screenshot({ path: join(OUT, `customer-topup-presets-${w}.png`) });
    });
    await withSetting('payments.topup_presets_kobo', [], async () => {
      await shoot(state, '/wallet', 'customer-wallet-topup-none', async (t, page, w) => {
        await openTopUp(t, page);
        const drawer = await page.evaluate(() => document.body.innerText);
        check(
          !/₦.?1,000\b/.test(drawer.split('Minimum')[0] ?? drawer),
          `${w}px: an admin's empty list draws no chips`,
        );
        await page.screenshot({ path: join(OUT, `customer-topup-none-${w}.png`) });
      });
    });

    console.log('\nW10 — a cancelled order says where the money went');
    await shoot(cancelledState, `/orders/${cancelledOrderId}`, 'customer-cancelled-money', (t) => {
      check(has(t, 'Where your money went'), 'the panel is on the page');
      check(has(t, 'Back in your Errand wallet'), 'the refund line is drawn from the order row');
      check(has(t, 'already done the work'), 'the three destinations are named');
    });
  }

  // -------------------------------------------------------------------- vendor
  if (args.app === 'vendor') {
    const owner = '443e3334-499c-430f-b165-a6662f9394ea'; // Chef Obinna's Grill
    const state = await sessionFor(owner, 'vendor-owner');
    // Ikenna Gas & Household — the one stall whose KYC is `submitted`.
    const waitingOwner = 'a6211098-f8da-4973-ad12-d588c340340a';
    const waitingState = await sessionFor(waitingOwner, 'vendor-waiting');

    console.log('\nW3 — the Orders accept rule at the live timeout');
    const readInfo = async (page, w, name) => {
      await page
        .getByRole('button', { name: /about this page/i })
        .first()
        .click()
        .catch(() => {});
      await page.waitForTimeout(700);
      const after = await page.evaluate(() => document.body.innerText);
      await page.screenshot({ path: join(OUT, `${name}-${w}.png`) });
      return after;
    };
    await shoot(state, '/orders', 'vendor-orders-accept-5', async (t, page, w) => {
      const after = await readInfo(page, w, 'vendor-orders-accept-5-hint');
      check(
        has(after, 'Accept within five minutes'),
        `${w}px: the window is orders.vendor_accept_timeout_minutes`,
      );
      check(!has(after, 'goes back to the platform'), `${w}px: the old, wrong outcome is gone`);
      check(has(after, 'refunded'), `${w}px: it says the customer is refunded`);
    });

    console.log('\nW3 — the same page with the timeout moved to 8');
    await withSetting('orders.vendor_accept_timeout_minutes', 8, async () => {
      await shoot(state, '/orders', 'vendor-orders-accept-8', async (t, page, w) => {
        const after = await readInfo(page, w, 'vendor-orders-accept-8-hint');
        check(has(after, 'Accept within eight minutes'), `${w}px: the copy followed the setting`);
      });
    });

    console.log('\nW4 — billing reads the lock lists');
    const openCancelDialog = async (page, w, name) => {
      await page
        .getByRole('button', { name: /^cancel subscription$/i })
        .first()
        .click()
        .catch(() => {});
      await page.waitForTimeout(800);
      const after = await page.evaluate(() => document.body.innerText);
      await page.screenshot({ path: join(OUT, `${name}-${w}.png`) });
      return after;
    };
    await shoot(state, '/billing', 'vendor-billing', async (t, page, w) => {
      const after = await openCancelDialog(page, w, 'vendor-billing-cancel-dialog');
      check(
        has(after, 'branding') && has(after, 'charts and insights'),
        `${w}px: the cancel dialog names billing.locked_features_on_platform_pct`,
      );
    });
    await withSetting('billing.locked_features_on_platform_pct', ['analytics'], async () => {
      await shoot(state, '/billing', 'vendor-billing-locked-analytics', async (t, page, w) => {
        const after = await openCancelDialog(page, w, 'vendor-billing-cancel-dialog-analytics');
        check(
          // The plan cards behind the dialog list "Branding" as a plan feature,
          // so the negative is the OLD SENTENCE, not the word.
          has(after, 'charts and insights lock') &&
            !has(after, 'priority dispatch and the featured listing'),
          `${w}px: the dialog follows the list the admin set`,
        );
      });
    });

    console.log('\nW6 — the KYC turnaround, as the stall waiting for a review');
    await shoot(waitingState, '/onboarding', 'vendor-kyc-turnaround', (t) => {
      check(has(t, 'a working day'), 'kyc.review_turnaround_text is on the waiting screen');
    });
    await withSetting('kyc.review_turnaround_text', 'three working days', async () => {
      await shoot(waitingState, '/onboarding', 'vendor-kyc-turnaround-moved', (t) => {
        check(has(t, 'three working days'), 'the screen follows the setting');
        check(!has(t, 'a working day'), 'and nothing repeats the old promise');
      });
    });

    console.log('\nW2 — support with an email set, then empty');
    await withSetting('support.email', 'qa-ops@example.test', async () => {
      await shoot(state, '/support', 'vendor-support-email-set', (t) => {
        check(has(t, 'Email Errand'), 'the email button is drawn');
      });
    });
    await shoot(state, '/support', 'vendor-support-no-email', (t) => {
      check(!has(t, 'Email Errand'), 'no email button while support.email is empty');
    });
  }

  // -------------------------------------------------------------------- runner
  if (args.app === 'runner') {
    const rider = '649fe70c-835a-4ba1-a5f3-a51f477151b9'; // Obiora Nwankwo
    const state = await sessionFor(rider, 'runner-obiora');
    const enRoute = '8706be80-b065-479d-baa9-969142b01ab0'; // Ifeanyi Eze, en_route on E14074
    const enRouteState = await sessionFor(enRoute, 'runner-en-route');
    const submitted = '7c6a7f35-cf18-46c1-874b-a4fd075f7e16'; // Nnaemeka Ibe, KYC submitted
    const submittedState = await sessionFor(submitted, 'runner-submitted');

    console.log('\nW3 — the delivery photo when the server asks for one');
    const toConfirm = async (page) => {
      for (let i = 0; i < 2; i++) {
        await page
          .getByRole('button', { name: /ride to|i've arrived|i’ve arrived/i })
          .first()
          .click({ timeout: 10_000 })
          .catch(() => {});
        await page.waitForTimeout(400);
      }
      await page.waitForTimeout(600);
    };
    await shoot(enRouteState, '/delivery', 'runner-delivery-photo-required', async (t, page, w) => {
      await toConfirm(page);
      const after = await page.evaluate(() => document.body.innerText);
      check(has(after, 'Delivery photo'), `${w}px: the photo field is there`);
      check(!has(after, '(optional)'), `${w}px: it is not marked optional`);
      check(has(after, 'Required before you confirm'), `${w}px: the tile says it is required`);
      await page.screenshot({ path: join(OUT, `runner-delivery-photo-required-${w}.png`) });
    });
    await withSetting('runner.delivery_photo_required', false, async () => {
      await shoot(
        enRouteState,
        '/delivery',
        'runner-delivery-photo-optional',
        async (t, page, w) => {
          await toConfirm(page);
          const after = await page.evaluate(() => document.body.innerText);
          check(has(after, 'Delivery photo (optional)'), `${w}px: the field is marked optional`);
          check(
            has(after, 'not asking for one'),
            `${w}px: the rider is told Errand is not asking for one`,
          );
          await page.screenshot({ path: join(OUT, `runner-delivery-photo-optional-${w}.png`) });
        },
      );
    });

    console.log('\nW6 — the KYC turnaround, as the rider waiting for a review');
    await shoot(submittedState, '/account', 'runner-kyc-turnaround', (t) => {
      check(has(t, 'a working day'), 'kyc.review_turnaround_text is on the account card');
    });
    await withSetting('kyc.review_turnaround_text', '', async () => {
      await shoot(submittedState, '/account', 'runner-kyc-no-promise', (t) => {
        check(!has(t, 'working day'), 'cleared, no promise is made at all');
        check(has(t, 'checking your documents'), 'and the sentence still reads');
      });
    });

    console.log('\nW5 — the score window is score.window_days');
    // The hero label is the STORED breakdown's window (what was measured); the
    // rule copy behind the info icon is `thresholds.window_days`, which
    // `runner_score_state` reads live. Only the second follows a change at once.
    const readScoreInfo = async (page, w, name) => {
      await page
        .getByRole('button', { name: /about this page/i })
        .first()
        .click()
        .catch(() => {});
      await page.waitForTimeout(700);
      const after = await page.evaluate(() => document.body.innerText);
      await page.screenshot({ path: join(OUT, `${name}-${w}.png`) });
      return after;
    };
    await shoot(state, '/score', 'runner-score-window', async (t, page, w) => {
      const after = await readScoreInfo(page, w, 'runner-score-window-hint');
      check(has(after, 'last 30 days'), `${w}px: the rule on screen is score.window_days`);
    });
    await withSetting('score.window_days', 14, async () => {
      await shoot(state, '/score', 'runner-score-window-14', async (t, page, w) => {
        const after = await readScoreInfo(page, w, 'runner-score-window-14-hint');
        check(has(after, 'last 14 days'), `${w}px: the rule followed the setting`);
      });
    });

    console.log('\nW2 — support');
    await shoot(state, '/support', 'runner-support-no-email', (t) => {
      check(!has(t, 'Email Errand'), 'no email button while support.email is empty');
      check(has(t, 'ops team responds'), 'support.response_time_text is on the card');
    });
    await withSetting('support.email', 'qa-ops@example.test', async () => {
      await shoot(state, '/support', 'runner-support-email-set', (t) => {
        check(has(t, 'Email Errand'), 'the email button is drawn');
      });
    });
  }
} finally {
  await browser.close();
}

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
