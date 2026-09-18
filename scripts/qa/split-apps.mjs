#!/usr/bin/env node
/**
 * Cancel-split build, Split-Apps — screenshots and checks for U1–U4.
 *
 *   node scripts/qa/split-apps.mjs customer --base http://localhost:3072 --refs E14682,E14079
 *   node scripts/qa/split-apps.mjs vendor   --base http://localhost:3073 --refs E15001
 *   node scripts/qa/split-apps.mjs runner   --base http://localhost:3074 --refs E15002
 *   node scripts/qa/split-apps.mjs admin    --base http://localhost:3075 --refs E15001,E15002
 *   node scripts/qa/split-apps.mjs support  --base http://localhost:3073   # or 3074
 *
 * Every page is opened as the real person it belongs to, never the service
 * role: the order's own customer (a session minted from a magic link for their
 * existing QA email, so nobody's password rotates), the stall's owner and the
 * rider (their QA logins in .qa/), the QA admin. The service role only reads
 * rows to find out who that is and what the screen should say.
 *
 * customer  Opens /orders/<id>, taps "Cancel this order", waits for the drawer
 *           (and the preview it re-asks for as it opens), screenshots it. Never
 *           taps the confirm button. When `customer_cancel_preview` exists, it
 *           is called with the customer's own JWT and every non-zero figure it
 *           returns must be on the drawer; when it does not, the run says STUB.
 * vendor    /orders/<id> as the stall's owner: the cancellation card, and the
 *           `cancel-vendor:<id>` credit (read via service role) on it.
 * runner    /delivery/cancelled/<id> as the rider: the `cancel-runner:<id>`
 *           credit on it, or no money line when there is none.
 * admin     /orders/<id>/money as the QA admin: the cancelled-order check and
 *           the plain labels; once, /settings?tab=cancellation.
 * support   the rewritten support topic, opened, in the vendor or runner app.
 *
 * Every page at 360 and 1280: no sideways scroll (scrollWidth <= width), no
 * page or console errors. Screenshots go to
 * docs/cancel-split-build/reports/split-apps/. Exit 0 when every check passes.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args, positionals } = parseArgs({
  options: {
    base: { type: 'string' },
    refs: { type: 'string', default: '' },
    tag: { type: 'string', default: '' },
  },
  allowPositionals: true,
  strict: true,
});
const mode = positionals[0];
if (
  ![
    'customer',
    'vendor',
    'runner',
    'admin',
    'admin-cancel',
    'wallet',
    'confirm',
    'support',
  ].includes(mode) ||
  !args.base
) {
  console.error(
    'usage: split-apps.mjs <customer|vendor|runner|admin|support> --base URL [--refs A,B]',
  );
  process.exit(1);
}
const refs = args.refs
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const OUT = join(root, 'docs/cancel-split-build/reports/split-apps');
const SCRATCH = join(root, '.qa/split-apps');
mkdirSync(OUT, { recursive: true });
mkdirSync(SCRATCH, { recursive: true });
const tag = args.tag ? `-${args.tag}` : '';

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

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
const get = async (p) => {
  const r = await fetch(`${U}/rest/v1/${p}`, { headers: svc });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(`${p.split('?')[0]}: ${JSON.stringify(j).slice(0, 200)}`);
  return j;
};
async function rpcAs(token, fn, body) {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const text = await r.text();
  let j;
  try {
    j = text ? JSON.parse(text) : null;
  } catch {
    j = text;
  }
  return { status: r.status, body: j };
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------
function stateFile(session, name) {
  const cookieName = `sb-${new URL(U).hostname.split('.')[0]}-auth-token`;
  const value = 'base64-' + Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const cookies = [];
  if (encodeURIComponent(value).length <= 3180) cookies.push({ name: cookieName, value });
  else
    for (let i = 0, n = 0; i < value.length; i += 3180, n++)
      cookies.push({ name: `${cookieName}.${n}`, value: value.slice(i, i + 3180) });
  const file = join(SCRATCH, `state-${name}.json`);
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

async function passwordSession(email, password, name) {
  const r = await fetch(`${U}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const session = await r.json();
  if (!session.access_token) throw new Error(`sign-in failed for ${email}`);
  return { file: stateFile(session, name), token: session.access_token };
}

/** A demo customer's session from a magic link for their existing QA email. */
async function customerSession(userId) {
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
  return {
    file: stateFile(session, `customer-${userId.slice(0, 8)}`),
    token: session.access_token,
    name: u.user_metadata?.display_name ?? u.email,
  };
}

const vendorCreds = (() => {
  const f = JSON.parse(readFileSync(join(root, '.qa/vendor-credentials.json'), 'utf8'));
  return [f, ...(f.others ?? [])];
})();
const riderCreds = (() => {
  const f = JSON.parse(readFileSync(join(root, '.qa/runner-credentials.json'), 'utf8'));
  return [f, ...(f.others ?? [])];
})();

// ---------------------------------------------------------------------------
// Browser
// ---------------------------------------------------------------------------
const HIDE_DEV = 'nextjs-portal { display: none !important; }';
const VIEWPORTS = { 360: { width: 360, height: 780 }, 1280: { width: 1280, height: 900 } };
const { chromium } = await import('playwright');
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
  await page.waitForTimeout(800);
  return { context, page, errors };
}
/**
 * [page width, the width asked for]. Not `innerWidth`: under mobile emulation
 * the layout viewport widens to fit content that overflows, so a page 657px
 * wide reports an innerWidth of 657 and would pass a check against itself.
 */
const widthOk = (page) =>
  page
    .evaluate(() => [Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), 0])
    .then(([sw]) => [sw, page.viewportSize().width]);
/** Page text with the narrow no-break space the customer app puts after ₦ made plain. */
const textOf = async (loc) => ((await loc.innerText()) ?? '').replace(/[  ]/g, ' ');

/** "₦6,100.18" or "₦5,500": kobo only when there are any (both apps' exact rule). */
const naira = (k) =>
  '₦' +
  (k % 100 === 0
    ? (k / 100).toLocaleString('en-NG', { maximumFractionDigits: 0 })
    : (k / 100).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const nairaSpaced = (k) => naira(k).replace('₦', '₦ ');

async function orderByRef(ref) {
  const [o] = await get(
    `orders?ref=eq.${ref}&select=id,ref,status,type,customer_id,vendor_id,runner_id,total_kobo,payment_method`,
  );
  if (!o) throw new Error(`no order ${ref}`);
  return o;
}
async function creditRow(orderId, prefix) {
  const [row] = await get(
    `wallet_transactions?idempotency_key=eq.${prefix}:${orderId}&status=eq.completed&select=amount_kobo,direction,wallet_id,type`,
  );
  return row ?? null;
}

// ---------------------------------------------------------------------------
// Modes
// ---------------------------------------------------------------------------
try {
  if (mode === 'customer') {
    for (const ref of refs) {
      const o = await orderByRef(ref);
      const who = await customerSession(o.customer_id);
      console.log(`\n${ref} (${o.status}, ${o.type}) as ${who.name}`);
      const pv = await rpcAs(who.token, 'customer_cancel_preview', { _order_id: o.id });
      const live = pv.status === 200 && pv.body && typeof pv.body === 'object';
      if (live) console.log(`   preview (customer JWT): ${JSON.stringify(pv.body)}`);
      else
        console.log(
          `   STUB: customer_cancel_preview -> ${pv.status} ${JSON.stringify(pv.body).slice(0, 120)}`,
        );

      for (const w of [360, 1280]) {
        const { context, page, errors } = await open(w, who.file, `/orders/${o.id}`);
        const trigger = page.getByRole('button', { name: /^Cancel this (order|errand)$/ });
        check(
          (await trigger.count()) === 1,
          `${ref} @${w}: the quiet "Cancel this…" trigger is there`,
        );
        await trigger.click();
        const dialog = page.getByRole('dialog');
        await dialog.waitFor({ state: 'visible', timeout: 20_000 });
        await page.waitForLoadState('networkidle').catch(() => {});
        await page.waitForTimeout(1200);
        const text = await textOf(dialog);
        const [sw, iw] = await widthOk(page);
        const [dsw, dcw] = await dialog.evaluate((d) => [d.scrollWidth, d.clientWidth]);
        check(sw <= iw, `${ref} @${w}: no sideways scroll`, `${sw} <= ${iw}`);
        check(dsw <= dcw, `${ref} @${w}: the drawer does not scroll sideways`, `${dsw} <= ${dcw}`);
        check(!/\d+%/.test(text), `${ref} @${w}: no percentage typed into the drawer`);
        if (live) {
          const b = pv.body;
          if (b.allowed === false || b.refusal) {
            check(/support/i.test(text), `${ref} @${w}: the refusal sends the customer to support`);
            check(
              !/Why are you cancelling/.test(text),
              `${ref} @${w}: no reason picker on a refusal`,
            );
          } else {
            for (const [k, label] of [
              ['refund_kobo', 'refund'],
              ['vendor_kobo', 'stall share'],
              ['runner_kobo', 'rider share'],
              ['platform_kobo', 'Errand share'],
            ]) {
              const v = Number(b[k] ?? 0);
              if (v > 0)
                check(
                  text.includes(nairaSpaced(v)),
                  `${ref} @${w}: the drawer shows the preview's ${label}`,
                  nairaSpaced(v),
                );
            }
            if (Number(b.paid_kobo) > 0 && Number(b.refund_kobo) === 0)
              check(/No refund at this stage/.test(text), `${ref} @${w}: says there is no refund`);
          }
        }
        check(errors.length === 0, `${ref} @${w}: no page or console errors`, errors.join(' | '));
        const file = join(OUT, `customer-drawer-${ref}${tag}-${w}.png`);
        await page.screenshot({ path: file });
        console.log(`   shot ${file.replace(root + '\\', '').replace(root + '/', '')}`);
        console.log(`   drawer text: ${text.replace(/\s+/g, ' ').slice(0, 400)}`);
        await context.close();
      }
    }
  }

  if (mode === 'vendor') {
    for (const ref of refs) {
      const o = await orderByRef(ref);
      const creds = vendorCreds.find((c) => c.vendor_id === o.vendor_id);
      if (!creds) throw new Error(`no QA login for the stall on ${ref}`);
      const s = await passwordSession(
        creds.email,
        creds.password,
        `vendor-${o.vendor_id.slice(0, 8)}`,
      );
      const credit = await creditRow(o.id, 'cancel-vendor');
      console.log(
        `\n${ref} (${o.status}) as ${creds.vendor_name}; cancel-vendor row: ${JSON.stringify(credit)}`,
      );
      for (const w of [360, 1280]) {
        const { context, page, errors } = await open(w, s.file, `/orders/${o.id}`);
        const card = page
          .locator('section', {
            hasText: /cancelled this order|could not take this order|No runner could be found/,
          })
          .last();
        await card.scrollIntoViewIfNeeded();
        const text = await textOf(card);
        const [sw, iw] = await widthOk(page);
        check(sw <= iw, `${ref} @${w}: no sideways scroll`, `${sw} <= ${iw}`);
        check(!/% of the order/.test(text), `${ref} @${w}: no "% of the order" on the card`);
        if (credit && credit.direction === '+') {
          check(
            text.includes(`You received ${naira(credit.amount_kobo)}`),
            `${ref} @${w}: "You received ${naira(credit.amount_kobo)}…" from the cancel-vendor row`,
          );
        } else {
          check(
            /Nothing was added to or taken from your wallet/.test(text),
            `${ref} @${w}: no row, so nothing was added`,
          );
        }
        check(errors.length === 0, `${ref} @${w}: no page or console errors`, errors.join(' | '));
        const file = join(OUT, `vendor-cancel-card-${ref}${tag}-${w}.png`);
        await page.screenshot({ path: file, fullPage: true });
        await card.screenshot({ path: file.replace('.png', '-card.png') });
        console.log(`   card text: ${text.replace(/\s+/g, ' ').slice(0, 400)}`);
        await context.close();
      }
    }
  }

  if (mode === 'runner') {
    for (const ref of refs) {
      const o = await orderByRef(ref);
      const creds = riderCreds.find((c) => c.runner_id === o.runner_id);
      if (!creds) throw new Error(`no QA login for the rider on ${ref}`);
      const s = await passwordSession(
        creds.email,
        creds.password,
        `runner-${o.runner_id.slice(0, 8)}`,
      );
      const credit = await creditRow(o.id, 'cancel-runner');
      console.log(
        `\n${ref} (${o.status}) as ${creds.runner_name ?? creds.name ?? creds.email}; cancel-runner row: ${JSON.stringify(credit)}`,
      );
      for (const w of [360, 1280]) {
        const { context, page, errors } = await open(w, s.file, `/delivery/cancelled/${o.id}`);
        check(
          new URL(page.url()).pathname.startsWith('/delivery/cancelled'),
          `${ref} @${w}: the cancelled screen, not a redirect`,
          page.url(),
        );
        const text = await textOf(page.locator('main'));
        const [sw, iw] = await widthOk(page);
        check(sw <= iw, `${ref} @${w}: no sideways scroll`, `${sw} <= ${iw}`);
        if (credit && credit.direction === '+') {
          check(
            /Paid for the trip/.test(text) && text.includes(naira(credit.amount_kobo)),
            `${ref} @${w}: "You were paid for the trip ${naira(credit.amount_kobo)}" from the cancel-runner row`,
          );
        } else {
          check(!/Paid for the trip/.test(text), `${ref} @${w}: no row, no money line`);
        }
        check(errors.length === 0, `${ref} @${w}: no page or console errors`, errors.join(' | '));
        const file = join(OUT, `runner-cancelled-${ref}${tag}-${w}.png`);
        await page.screenshot({ path: file, fullPage: true });
        console.log(`   screen text: ${text.replace(/\s+/g, ' ').slice(0, 400)}`);
        await context.close();
      }
    }
  }

  if (mode === 'admin') {
    const creds = JSON.parse(readFileSync(join(root, '.qa/credentials.json'), 'utf8'));
    const s = await passwordSession(creds.email, creds.password, 'admin');
    for (const ref of refs) {
      const o = await orderByRef(ref);
      const vendor = await creditRow(o.id, 'cancel-vendor');
      const rider = await creditRow(o.id, 'cancel-runner');
      console.log(
        `\n${ref} (${o.status}); stall ${JSON.stringify(vendor)}; rider ${JSON.stringify(rider)}`,
      );
      for (const w of [360, 1280]) {
        const { context, page, errors } = await open(w, s.file, `/orders/${o.id}/money`);
        const text = await textOf(page.locator('main'));
        const [sw, iw] = await widthOk(page);
        check(sw <= iw, `${ref} @${w}: no sideways scroll`, `${sw} <= ${iw}`);
        check(
          !/Not settled yet/.test(text),
          `${ref} @${w}: a cancelled order is checked, not "Not settled yet"`,
        );
        check(/Cancellation balances/.test(text), `${ref} @${w}: "Cancellation balances"`);
        for (const l of [
          'Refunded to the customer',
          'Paid to the stall',
          'Paid to the rider',
          'Kept by Errand',
          'Paid through Errand',
        ])
          check(text.includes(l), `${ref} @${w}: "${l}"`);
        if (vendor)
          check(
            /Cancelled: paid for food prepared/.test(text),
            `${ref} @${w}: the stall's credit is labelled`,
          );
        if (rider)
          check(
            /Cancelled: paid for the trip/.test(text),
            `${ref} @${w}: the rider's credit is labelled`,
          );
        check(errors.length === 0, `${ref} @${w}: no page or console errors`, errors.join(' | '));
        const file = join(OUT, `admin-money-${ref}${tag}-${w}.png`);
        await page.screenshot({ path: file, fullPage: true });
        await context.close();
      }
    }
    for (const w of [360, 1280]) {
      const { context, page, errors } = await open(w, s.file, '/settings?tab=cancellation');
      const row = page.locator('[id="cancellation.refund_pct"]');
      await row.scrollIntoViewIfNeeded();
      const text = await textOf(row);
      const [sw, iw] = await widthOk(page);
      check(sw <= iw, `settings @${w}: no sideways scroll`, `${sw} <= ${iw}`);
      check(/Share of the food refunded/.test(text), `settings @${w}: the label says food`);
      check(
        /share of the food/i.test(text) && /delivery and service fees/.test(text),
        `settings @${w}: the help says food and the fee rule`,
      );
      check(errors.length === 0, `settings @${w}: no page or console errors`, errors.join(' | '));
      await page.screenshot({
        path: join(OUT, `admin-settings-cancellation${tag}-${w}.png`),
        fullPage: true,
      });
      await row.getByRole('button', { name: /^Edit / }).click();
      const dlg = page.getByRole('dialog');
      await dlg.waitFor({ state: 'visible' });
      await page.waitForTimeout(500);
      const dtext = await textOf(dlg);
      check(/share of the food/i.test(dtext), `settings editor @${w}: the help is in the editor`);
      check(
        /paid to the stall instead/.test(dtext),
        `settings editor @${w}: the consequence names the stall`,
      );
      await page.screenshot({
        path: join(OUT, `admin-settings-cancellation-editor${tag}-${w}.png`),
      });
      await context.close();
    }
  }

  if (mode === 'admin-cancel') {
    // Outside U1-U4: the admin cancel dialog quoting admin_cancel_preview. Opens the
    // dialog from the order page's More menu; never types CANCEL, never confirms.
    const creds = JSON.parse(readFileSync(join(root, '.qa/credentials.json'), 'utf8'));
    const s = await passwordSession(creds.email, creds.password, 'admin');
    for (const ref of refs) {
      const o = await orderByRef(ref);
      const pv = await rpcAs(s.token, 'admin_cancel_preview', { _order_id: o.id });
      const full = await rpcAs(s.token, 'admin_cancel_preview', {
        _order_id: o.id,
        _refund_pct: 100,
      });
      console.log(`\n${ref} (${o.status}) preview ${pv.status} ${JSON.stringify(pv.body)}`);
      for (const w of [360, 1280]) {
        const { context, page, errors } = await open(w, s.file, `/orders/${o.id}`);
        await page.getByRole('button', { name: `More actions for order ${ref}` }).click();
        await page.getByRole('menuitem', { name: 'Cancel order' }).click();
        const dlg = page.getByRole('alertdialog');
        await dlg.waitFor({ state: 'visible' });
        await dlg
          .getByText(
            /Refund to the customer|Nothing was paid|cannot be cancelled|is refused|Could not work out/,
          )
          .first()
          .waitFor({ timeout: 60_000 });
        await page.waitForTimeout(400);
        let text = await textOf(dlg);
        const [sw, iw] = await widthOk(page);
        check(sw <= iw, `${ref} @${w}: no sideways scroll`, `${sw} <= ${iw}`);
        const b = pv.body ?? {};
        if (b.allowed === false) {
          check(text.includes(b.hint ?? '~'), `${ref} @${w}: the refusal hint is shown`);
          // Everything the dialog asks for, typed: Confirm must still refuse.
          await dlg.getByRole('textbox').first().fill('QA split-apps: the refusal holds');
          await dlg.getByRole('textbox').last().fill('CANCEL');
          await page.waitForTimeout(300);
          check(
            await dlg.getByRole('button', { name: 'Cancel order' }).isDisabled(),
            `${ref} @${w}: Confirm stays disabled with a reason and CANCEL typed`,
          );
        } else {
          for (const [k, label] of [
            ['refund_kobo', 'Refund to the customer'],
            ['vendor_kobo', 'Paid to the stall'],
            ['runner_kobo', 'Paid to the rider'],
            ['platform_kobo', 'Kept by Errand'],
          ]) {
            const v = Number(b[k] ?? 0);
            if (v > 0 || k === 'refund_kobo')
              check(
                text.includes(label) && text.includes(naira(v).replace(/\.\d\d$/, '')),
                `${ref} @${w}: "${label}" ${naira(v)} from admin_cancel_preview`,
              );
          }
        }
        await page.screenshot({ path: join(OUT, `admin-cancel-dialog-${ref}${tag}-${w}.png`) });
        if (b.allowed !== false && Number(b.paid_kobo) > 0) {
          await dlg.getByRole('checkbox').click();
          await dlg.getByRole('textbox', { name: 'Share of the food refunded' }).fill('100');
          await page.waitForTimeout(4000);
          text = await textOf(dlg);
          const fb = full.body ?? {};
          check(
            text.includes(naira(Number(fb.refund_kobo)).replace(/\.\d\d$/, '')) &&
              !text.includes('Paid to the stall') &&
              !text.includes('Paid to the rider'),
            `${ref} @${w}: at 100% everything back (${naira(Number(fb.refund_kobo))}) and nobody else paid`,
          );
          await page.screenshot({
            path: join(OUT, `admin-cancel-dialog-${ref}-override100${tag}-${w}.png`),
          });
        }
        check(errors.length === 0, `${ref} @${w}: no page or console errors`, errors.join(' | '));
        console.log(`   dialog text: ${text.replace(/\s+/g, ' ').slice(0, 420)}`);
        await context.close();
      }
    }
  }

  if (mode === 'confirm') {
    // U1 end to end: cancel IN THE BROWSER, at 360, as the order's own customer, and
    // compare the rows the tap wrote with the figures the drawer showed. Use only on
    // orders staged for it (scripts/qa/split-apps-live.mjs): this really cancels.
    for (const ref of refs) {
      const o = await orderByRef(ref);
      const who = await customerSession(o.customer_id);
      const pv = (await rpcAs(who.token, 'customer_cancel_preview', { _order_id: o.id })).body;
      console.log(`\n${ref} (${o.status}) as ${who.name}; preview ${JSON.stringify(pv)}`);
      const { context, page, errors } = await open(360, who.file, `/orders/${o.id}`);
      await page.getByRole('button', { name: /^Cancel this (order|errand)$/ }).click();
      const dialog = page.getByRole('dialog');
      await dialog.waitFor({ state: 'visible' });
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(1200);
      const shown = await textOf(dialog);
      check(
        shown.includes(nairaSpaced(Number(pv.refund_kobo))),
        `${ref}: the drawer says ${naira(Number(pv.refund_kobo))} back`,
      );
      await dialog.getByRole('button', { name: 'I changed my mind' }).click();
      await page.screenshot({ path: join(OUT, `customer-confirm-${ref}-before-360.png`) });
      await dialog.getByRole('button', { name: /^Cancel (order|errand)$/ }).click();
      const toast = page.getByText('Order cancelled', { exact: true });
      await toast.waitFor({ timeout: 60_000 });
      await page.waitForTimeout(800);
      const toastText =
        (await textOf(page.locator('body'))).match(/Order cancelled\s*([^\n]*)/)?.[1] ?? '';
      await page.screenshot({ path: join(OUT, `customer-confirm-${ref}-after-360.png`) });

      const rows = await get(
        `wallet_transactions?related_order_id=eq.${o.id}&status=eq.completed&select=type,direction,amount_kobo,idempotency_key,wallet_id`,
      );
      const refunded = rows
        .filter((r) => r.type === 'refund' && r.wallet_id === o.customer_id)
        .reduce((s, r) => s + Number(r.amount_kobo), 0);
      const stall = rows.find((r) => (r.idempotency_key ?? '').startsWith('cancel-vendor:'));
      const trip = rows.find((r) => (r.idempotency_key ?? '').startsWith('cancel-runner:'));
      const [after] = await get(`orders?select=status&id=eq.${o.id}`);
      check(after.status === 'cancelled_by_customer', `${ref}: the tap cancelled it`, after.status);
      check(
        refunded === Number(pv.refund_kobo),
        `${ref}: refund written ${naira(refunded)} = drawer ${naira(Number(pv.refund_kobo))}`,
      );
      check(
        Number(stall?.amount_kobo ?? 0) === Number(pv.vendor_kobo),
        `${ref}: stall credit ${naira(Number(stall?.amount_kobo ?? 0))} = drawer ${naira(Number(pv.vendor_kobo))}`,
      );
      check(
        Number(trip?.amount_kobo ?? 0) === Number(pv.runner_kobo),
        `${ref}: rider credit ${naira(Number(trip?.amount_kobo ?? 0))} = drawer ${naira(Number(pv.runner_kobo))}`,
      );
      check(
        Number(pv.refund_kobo) > 0
          ? toastText.replace(/[  ]/g, ' ').includes(nairaSpaced(Number(pv.refund_kobo)))
          : true,
        `${ref}: the toast repeats what came back`,
        toastText,
      );
      check(errors.length === 0, `${ref}: no page or console errors`, errors.join(' | '));
      await context.close();
    }
  }

  if (mode === 'wallet') {
    // U6: the wallet histories. vendor app (3073): each ref's stall owner, /wallet
    // searched for the order; runner app (3074): each ref's rider, /wallet?type=earnings.
    const vendorApp = !/3074/.test(args.base);
    for (const ref of refs) {
      const o = await orderByRef(ref);
      const prefix = vendorApp ? 'cancel-vendor' : 'cancel-runner';
      const credit = await creditRow(o.id, prefix);
      const creds = vendorApp
        ? vendorCreds.find((c) => c.vendor_id === o.vendor_id)
        : riderCreds.find((c) => c.runner_id === o.runner_id);
      if (!creds) throw new Error(`no QA login for ${ref}`);
      const s = await passwordSession(creds.email, creds.password, `wallet-${prefix}-${ref}`);
      const path = vendorApp ? `/wallet?q=${ref}` : '/wallet?type=earnings';
      // The stall's row: the "Cancellation" badge, then (after "Description" in the
      // stacked 360 layout) "Food prepared". The rider's row: "Trip, cancelled order".
      const want = vendorApp
        ? /Cancellation[\s\S]{0,40}(Food|Order) prepared/
        : /Trip, cancelled order/;
      console.log(`\n${ref}: ${prefix} row ${JSON.stringify(credit)}`);
      for (const w of [360, 1280]) {
        const { context, page, errors } = await open(w, s.file, path);
        const text = await textOf(page.locator('main'));
        const [sw, iw] = await widthOk(page);
        check(sw <= iw, `${ref} wallet @${w}: no sideways scroll`, `${sw} <= ${iw}`);
        if (credit) {
          check(want.test(text), `${ref} wallet @${w}: the share is named "${want.source}"`);
          check(
            text.includes(naira(credit.amount_kobo)) ||
              text.includes(naira(credit.amount_kobo).replace(/\.\d\d$/, '')),
            `${ref} wallet @${w}: the share's amount ${naira(credit.amount_kobo)} is on the row`,
          );
          check(
            vendorApp
              ? !/Food prepared for cancelled order/.test(text)
              : !/Delivery fee[^s]*Trip on cancelled/.test(text),
            `${ref} wallet @${w}: the raw note is not repeated as the label`,
          );
        }
        check(
          errors.length === 0,
          `${ref} wallet @${w}: no page or console errors`,
          errors.join(' | '),
        );
        await page.screenshot({
          path: join(OUT, `${vendorApp ? 'vendor' : 'runner'}-wallet-${ref}${tag}-${w}.png`),
          fullPage: true,
        });
        console.log(`   text: ${text.replace(/\s+/g, ' ').slice(0, 300)}`);
        await context.close();
      }
    }
  }

  if (mode === 'support') {
    const vendorApp = !/3074/.test(args.base);
    const s = vendorApp
      ? await passwordSession(vendorCreds[0].email, vendorCreds[0].password, 'vendor-support')
      : await passwordSession(riderCreds[4].email, riderCreds[4].password, 'runner-support');
    const q = vendorApp
      ? 'A customer cancelled an order I had already started'
      : 'The order I was carrying was cancelled';
    for (const w of [360, 1280]) {
      const { context, page, errors } = await open(w, s.file, '/support');
      const topic = page.locator('summary', { hasText: q }).first();
      await topic.scrollIntoViewIfNeeded();
      await topic.click();
      await page.waitForTimeout(600);
      const text = await textOf(page.locator('main'));
      const [sw, iw] = await widthOk(page);
      check(
        sw <= iw,
        `${vendorApp ? 'vendor' : 'runner'} support @${w}: no sideways scroll`,
        `${sw} <= ${iw}`,
      );
      if (vendorApp) {
        check(
          !/earns nobody anything/.test(text),
          `vendor support @${w}: the old "earns nobody anything" is gone`,
        );
        check(
          /you are paid for the food you prepared/.test(text),
          `vendor support @${w}: the new rule is there`,
        );
      } else {
        check(!/nothing is added/i.test(text), `runner support @${w}: "nothing is added" is gone`);
        check(
          /you are paid for the trip/.test(text),
          `runner support @${w}: the new rule is there`,
        );
      }
      check(!/\d+%/.test(text), `support @${w}: no percentage typed into copy`);
      check(errors.length === 0, `support @${w}: no page or console errors`, errors.join(' | '));
      // The opened topic's own card: the answer is what is being proven.
      const card = page.locator('article', { has: topic }).first();
      await card.scrollIntoViewIfNeeded();
      await card.screenshot({
        path: join(OUT, `${vendorApp ? 'vendor' : 'runner'}-support-topic${tag}-${w}.png`),
      });
      await context.close();
    }
  }
} catch (e) {
  console.error(`\nERROR ${e.message}`);
  failures++;
} finally {
  await browser.close();
}

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
