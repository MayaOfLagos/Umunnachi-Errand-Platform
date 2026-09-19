#!/usr/bin/env node
/**
 * Fix-second build, Apps — admin-web proofs for A1 and A4, in a real browser
 * signed in as the QA admin, against a running dev server.
 *
 *   node scripts/qa/login.mjs --base http://localhost:3065     # once, writes .qa/state.json
 *   node scripts/qa/fix2-apps-admin.mjs --base http://localhost:3065
 *   node scripts/qa/fix2-apps-admin.mjs --base ... --only a4
 *
 * A4  /vendors at 360 and 1280: the page never scrolls sideways
 *     (documentElement.scrollWidth <= innerWidth); screenshots.
 *
 * A1  Three throwaway stalls, created through the admin RPCs with the QA
 *     admin's JWT (owner: Nkwo Farm Produce's owner, as stall-lifecycle.mjs
 *     does), each driven through the vendors list's row menu in the browser:
 *       approved + hidden     KYC approved with _keep_hidden -> pending_review.
 *                             Menu offers Make visible; confirming it leaves
 *                             the stall `closed`.
 *       approved + suspended  Menu offers Reinstate only; the dialog says
 *                             "Visible again. The owner opens it."; confirming
 *                             leaves the stall `closed`, never `open`.
 *       unapproved + suspended  Reinstate brings it back to `pending_review`.
 *     Then the vendor page's header menu: Make visible on a hidden approved
 *     stall, and Reinstate on the suspended approved one, both to `closed`.
 *     Every status is read back through the service role, with the
 *     `vendor_status_changed` audit row the RPC writes (actor = the QA admin),
 *     which proves the write went through `admin_set_vendor_status` as the
 *     signed-in admin and not around it.
 *
 * kyc (not in the default set: --only kyc)
 *     A throwaway stall with KYC submitted: the Approve dialog's keep-hidden
 *     help text points at Make visible (360, 1280), cancelled. And Uche Suya
 *     Spot's seeded owner ID answer, which pointed at a missing object before
 *     the A3 repair, opens as the placeholder JPEG from the signed URL.
 *
 * Cleanup: the throwaway stalls (cascading KYC, attendance and vendor audit rows),
 * their `audit_log` rows and their KYC notifications are deleted in `finally`.
 * Screenshots go to docs/fix-second-build/reports/apps/. Exit 0 when every
 * check passes.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3065' },
    only: { type: 'string', default: 'a4,a1' },
  },
  strict: true,
});
const steps = new Set(args.only.split(',').map((s) => s.trim()));
const OUT = join(root, 'docs/fix-second-build/reports/apps');
mkdirSync(OUT, { recursive: true });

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
const del = async (t, q) => {
  const r = await fetch(`${U}/rest/v1/${t}?${q}`, {
    method: 'DELETE',
    headers: { ...svc, prefer: 'return=minimal' },
  });
  if (!r.ok) throw new Error(`DELETE ${t}: ${(await r.text()).slice(0, 200)}`);
};

async function signIn(email, password) {
  const r = await fetch(`${U}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error(`sign-in failed for ${email}`);
  return { token: j.access_token, id: j.user.id };
}
async function rpcAs(token, fn, body) {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${fn} -> ${r.status} ${text.slice(0, 240)}`);
  return text ? JSON.parse(text) : null;
}

const HIDE_DEV = 'nextjs-portal { display: none !important; }';
const VIEWPORTS = { 360: { width: 360, height: 780 }, 1280: { width: 1280, height: 900 } };
const STATE = join(root, '.qa/state.json');

async function open(browser, width, path) {
  const context = await browser.newContext({
    viewport: VIEWPORTS[width],
    deviceScaleFactor: width === 360 ? 2 : 1,
    isMobile: width === 360,
    hasTouch: width === 360,
    storageState: STATE,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.goto(`${args.base}${path}`, { waitUntil: 'networkidle', timeout: 180_000 });
  if (new URL(page.url()).pathname.startsWith('/login'))
    throw new Error('landed on /login: run scripts/qa/login.mjs --base ' + args.base);
  await page.addStyleTag({ content: HIDE_DEV }).catch(() => {});
  await page.waitForTimeout(800);
  return { context, page, errors };
}

// `viewport` is the width passed to `setViewportSize`. Comparing with
// `window.innerWidth` could never fail under mobile emulation, where the layout
// viewport grows to fit overflowing content (admin-control build, harness note).
async function widths(page, viewport) {
  const m = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    table: (() => {
      const c = document.querySelector('[data-slot="table-container"]');
      return c ? { scrollWidth: c.scrollWidth, clientWidth: c.clientWidth } : null;
    })(),
  }));
  return { ...m, innerWidth: viewport };
}

const statusOf = async (id) => (await get(`vendors?id=eq.${id}&select=status`))[0]?.status;
const lastAudit = async (id) =>
  (
    await get(
      `audit_log?entity_id=eq.${id}&action=eq.vendor_status_changed&select=actor_id,after,created_at&order=created_at.desc&limit=1`,
    )
  )[0];

async function waitForStatus(id, want, ms = 20_000) {
  const until = Date.now() + ms;
  let s;
  while (Date.now() < until) {
    s = await statusOf(id);
    if (s === want) return s;
    await new Promise((r) => setTimeout(r, 500));
  }
  return s;
}

const browser = await chromium.launch();
const created = [];
try {
  // --- A4 ------------------------------------------------------------------
  if (steps.has('a4')) {
    console.log('\nA4 - /vendors fits the viewport');
    for (const w of [1280, 360]) {
      const { context, page, errors } = await open(browser, w, '/vendors');
      const m = await widths(page, w);
      check(
        m.scrollWidth <= m.innerWidth,
        `${w}px: the page does not scroll sideways`,
        `documentElement.scrollWidth ${m.scrollWidth}, innerWidth ${m.innerWidth}; table container ${m.table ? `${m.table.scrollWidth}/${m.table.clientWidth}` : 'n/a'}`,
      );
      if (w === 1280) {
        check(
          m.table && m.table.scrollWidth <= m.table.clientWidth,
          '1280px: the columns fit the card, so the row menu is not scrolled out of view',
          m.table ? `${m.table.scrollWidth}/${m.table.clientWidth}` : 'n/a',
        );
        const cut = await page.evaluate(() =>
          [...document.querySelectorAll('tbody .truncate')]
            .filter((e) => e.scrollWidth > e.clientWidth + 1)
            .map((e) => e.textContent.trim()),
        );
        check(
          cut.length === 0,
          '1280px: no live shop or owner name is cut off',
          JSON.stringify(cut),
        );
      }
      check(
        errors.length === 0,
        `${w}px: no page or console errors`,
        errors.join(' | ').slice(0, 200),
      );
      await page.screenshot({ path: join(OUT, `admin-vendors-${w}.png`), fullPage: w === 1280 });
      await context.close();
    }
  }

  // --- A1 ------------------------------------------------------------------
  if (steps.has('a1')) {
    console.log('\nA1 - reinstate to closed, Make visible');
    const adminCreds = JSON.parse(readFileSync(join(root, '.qa/credentials.json'), 'utf8'));
    const vendorCreds = JSON.parse(readFileSync(join(root, '.qa/vendor-credentials.json'), 'utf8'));
    const nkwo = [vendorCreds, ...(vendorCreds.others ?? [])].find(
      (v) => v.vendor_name === 'Nkwo Farm Produce',
    );
    const admin = await signIn(adminCreds.email, adminCreds.password);
    const ownerId = (await get(`vendors?id=eq.${nkwo.vendor_id}&select=owner_id`))[0].owner_id;
    const village = (await get('villages?select=id&limit=1'))[0];

    const PREFIX = 'QA Fix2 Apps';
    // Leftovers from an interrupted run.
    for (const v of await get(`vendors?name=like.${encodeURIComponent(PREFIX)}*&select=id`)) {
      await del('audit_log', `entity_id=eq.${v.id}`);
      await del('vendors', `id=eq.${v.id}`);
    }

    const make = async (label, phoneTail) => {
      const row = await rpcAs(admin.token, 'admin_create_vendor', {
        _payload: {
          name: `${PREFIX} ${label} (delete me)`,
          owner_id: ownerId,
          category: 'food',
          lat: 6.0,
          lng: 7.0,
          village_id: village?.id ?? null,
          phone: `+23480100009${phoneTail}`,
        },
      });
      created.push(row.id);
      return row;
    };
    const submitKyc = async (id) => {
      const r = await fetch(`${U}/rest/v1/vendor_kyc?on_conflict=vendor_id`, {
        method: 'POST',
        headers: { ...svc, prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          vendor_id: id,
          status: 'submitted',
          submitted_at: new Date().toISOString(),
        }),
      });
      if (!r.ok) throw new Error(`vendor_kyc: ${(await r.text()).slice(0, 200)}`);
    };

    // approved + hidden
    const hidden = await make('Approved Hidden', '1');
    await submitKyc(hidden.id);
    await rpcAs(admin.token, 'admin_review_kyc', {
      _vendor_id: hidden.id,
      _decision: 'approved',
      _note: 'QA proof fix2 A1: approve, keep hidden',
      _keep_hidden: true,
    });
    // approved + suspended
    const susp = await make('Approved Suspended', '2');
    await submitKyc(susp.id);
    await rpcAs(admin.token, 'admin_review_kyc', {
      _vendor_id: susp.id,
      _decision: 'approved',
      _note: 'QA proof fix2 A1: approve',
    });
    await rpcAs(admin.token, 'admin_set_vendor_status', {
      _vendor_id: susp.id,
      _status: 'suspended',
      _reason: 'QA proof fix2 A1: suspend before reinstating',
    });
    // unapproved + suspended
    const unapproved = await make('Unapproved Suspended', '3');
    await rpcAs(admin.token, 'admin_set_vendor_status', {
      _vendor_id: unapproved.id,
      _status: 'suspended',
      _reason: 'QA proof fix2 A1: suspend before reinstating',
    });

    check(
      (await statusOf(hidden.id)) === 'pending_review' &&
        (await get(`vendor_kyc?vendor_id=eq.${hidden.id}&select=status`))[0]?.status === 'approved',
      'fixture: approved stall kept hidden is pending_review with KYC approved',
    );
    check((await statusOf(susp.id)) === 'suspended', 'fixture: approved stall is suspended');
    check(
      (await statusOf(unapproved.id)) === 'suspended',
      'fixture: unapproved stall is suspended',
    );

    const menuItems = async (page) =>
      page
        .locator('[role="menu"] [role="menuitem"]')
        .evaluateAll((els) => els.map((e) => e.textContent.trim()));

    /** Row menu -> item -> dialog -> reason -> confirm; returns the dialog text. */
    async function viaRow(width, stall, item, reason, shotName) {
      const { context, page, errors } = await open(
        browser,
        width,
        `/vendors?q=${encodeURIComponent(PREFIX)}`,
      );
      await page.getByRole('button', { name: `Actions for ${stall.name}` }).click();
      await page.waitForSelector('[role="menu"]');
      const items = await menuItems(page);
      if (shotName) await page.screenshot({ path: join(OUT, `${shotName}-menu-${width}.png`) });
      await page.getByRole('menuitem', { name: item, exact: true }).click();
      const dialog = page.getByRole('alertdialog');
      await dialog.waitFor();
      const text = (await dialog.innerText()).replace(/\s+/g, ' ');
      await dialog.locator('textarea').fill(reason);
      if (shotName) await page.screenshot({ path: join(OUT, `${shotName}-dialog-${width}.png`) });
      const confirmName = { 'Make visible': 'Make visible', Reinstate: 'Reinstate vendor' }[item];
      await dialog.getByRole('button', { name: confirmName, exact: true }).click();
      await dialog.waitFor({ state: 'hidden', timeout: 30_000 }).catch(() => {});
      await context.close();
      return { items, text, errors };
    }

    // 1. Make visible from the row menu (1280)
    let r = await viaRow(
      1280,
      hidden,
      'Make visible',
      'QA proof fix2 A1: make visible (row menu)',
      'admin-a1-row-make-visible',
    );
    check(
      r.items.includes('Make visible') &&
        r.items.includes('Suspend') &&
        !r.items.includes('Reinstate'),
      'row menu on an approved hidden stall offers Make visible and Suspend',
      JSON.stringify(r.items),
    );
    check(
      r.text.includes('Customers can see the stall, closed. The owner opens it.'),
      'Make visible dialog says what happens',
      r.text.slice(0, 140),
    );
    let s = await waitForStatus(hidden.id, 'closed');
    let a = await lastAudit(hidden.id);
    check(s === 'closed', 'Make visible (row menu) leaves the stall closed', s);
    check(
      a?.actor_id === admin.id && a?.after?.status === 'closed',
      'through admin_set_vendor_status as the signed-in QA admin (audit row)',
      `actor ${a?.actor_id?.slice(0, 8)}, after.status ${a?.after?.status}`,
    );
    check(r.errors.length === 0, 'no page or console errors', r.errors.join(' | ').slice(0, 200));

    // 2. Reinstate an approved suspended stall from the row menu (360)
    r = await viaRow(
      360,
      susp,
      'Reinstate',
      'QA proof fix2 A1: reinstate (row menu)',
      'admin-a1-row-reinstate',
    );
    check(
      (r.items.length === 1 && r.items[0] === 'Reinstate') ||
        (r.items.includes('Reinstate') &&
          !r.items.includes('Make visible') &&
          !r.items.includes('Suspend')),
      'row menu on a suspended stall offers Reinstate and not Suspend or Make visible',
      JSON.stringify(r.items),
    );
    check(
      r.text.includes('Visible again. The owner opens it.'),
      'Reinstate dialog: "Visible again. The owner opens it."',
      r.text.slice(0, 140),
    );
    s = await waitForStatus(susp.id, 'closed');
    a = await lastAudit(susp.id);
    check(s === 'closed', 'Reinstate (row menu) leaves an approved stall closed, not open', s);
    check(
      a?.actor_id === admin.id && a?.after?.status === 'closed',
      'audit row: admin, closed',
      `${a?.after?.status}`,
    );

    // 3. Reinstate an unapproved suspended stall (1280)
    r = await viaRow(
      1280,
      unapproved,
      'Reinstate',
      'QA proof fix2 A1: reinstate unapproved (row menu)',
      'admin-a1-row-reinstate-unapproved',
    );
    check(
      r.text.includes('Back in review.'),
      'Reinstate dialog on an unapproved stall says it goes back to review',
      r.text.slice(0, 160),
    );
    s = await waitForStatus(unapproved.id, 'pending_review');
    check(
      s === 'pending_review',
      'Reinstate leaves an unapproved stall pending_review (hidden)',
      s,
    );

    // 4. Header menu: Make visible and Reinstate on the vendor page (360 and 1280)
    await rpcAs(admin.token, 'admin_set_vendor_status', {
      _vendor_id: hidden.id,
      _status: 'pending_review',
      _reason: 'QA proof fix2 A1: hide again for the header menu',
    });
    await rpcAs(admin.token, 'admin_set_vendor_status', {
      _vendor_id: susp.id,
      _status: 'suspended',
      _reason: 'QA proof fix2 A1: suspend again for the header menu',
    });
    for (const [width, stall, item, want, shot] of [
      [360, hidden, 'Make visible', 'closed', 'admin-a1-header-make-visible'],
      [1280, susp, 'Reinstate', 'closed', 'admin-a1-header-reinstate'],
    ]) {
      const { context, page, errors } = await open(browser, width, `/vendors/${stall.id}`);
      await page.getByRole('button', { name: 'More', exact: true }).click();
      await page.waitForSelector('[role="menu"]');
      const items = await menuItems(page);
      await page.screenshot({ path: join(OUT, `${shot}-menu-${width}.png`) });
      await page.getByRole('menuitem', { name: item, exact: true }).click();
      const dialog = page.getByRole('alertdialog');
      await dialog.waitFor();
      await dialog.locator('textarea').fill(`QA proof fix2 A1: ${item} (header menu)`);
      await page.screenshot({ path: join(OUT, `${shot}-dialog-${width}.png`) });
      await dialog
        .getByRole('button', {
          name: item === 'Reinstate' ? 'Reinstate vendor' : 'Make visible',
          exact: true,
        })
        .click();
      await dialog.waitFor({ state: 'hidden', timeout: 30_000 }).catch(() => {});
      const got = await waitForStatus(stall.id, want);
      check(items.includes(item), `${width}px header menu offers ${item}`, JSON.stringify(items));
      check(got === want, `${item} from the header menu leaves the stall ${want}`, got);
      check(
        errors.length === 0,
        `${width}px: no page or console errors`,
        errors.join(' | ').slice(0, 200),
      );
      await page.waitForTimeout(1200);
      await page.screenshot({ path: join(OUT, `${shot}-after-${width}.png`) });
      await context.close();
    }
  }

  // --- KYC tab: the keep-hidden help text (A1) and a seeded file opening (A3) ---
  if (steps.has('kyc')) {
    console.log('\nKYC tab - Make visible help text; a seeded KYC file opens');
    const adminCreds = JSON.parse(readFileSync(join(root, '.qa/credentials.json'), 'utf8'));
    const vendorCreds = JSON.parse(readFileSync(join(root, '.qa/vendor-credentials.json'), 'utf8'));
    const all = [vendorCreds, ...(vendorCreds.others ?? [])];
    const nkwo = all.find((v) => v.vendor_name === 'Nkwo Farm Produce');
    const admin = await signIn(adminCreds.email, adminCreds.password);
    const ownerId = (await get(`vendors?id=eq.${nkwo.vendor_id}&select=owner_id`))[0].owner_id;
    const row = await rpcAs(admin.token, 'admin_create_vendor', {
      _payload: {
        name: 'QA Fix2 Apps KYC Submitted (delete me)',
        owner_id: ownerId,
        category: 'food',
        lat: 6.0,
        lng: 7.0,
        phone: '+2348010000094',
      },
    });
    created.push(row.id);
    const up = await fetch(`${U}/rest/v1/vendor_kyc?on_conflict=vendor_id`, {
      method: 'POST',
      headers: { ...svc, prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        vendor_id: row.id,
        status: 'submitted',
        submitted_at: new Date().toISOString(),
      }),
    });
    if (!up.ok) throw new Error(`vendor_kyc: ${(await up.text()).slice(0, 200)}`);

    for (const w of [360, 1280]) {
      const { context, page, errors } = await open(browser, w, `/vendors/${row.id}?tab=kyc`);
      await page.getByRole('button', { name: 'Approve', exact: true }).click();
      const dialog = page.getByRole('alertdialog');
      await dialog.waitFor();
      const text = (await dialog.innerText()).replace(/\s+/g, ' ');
      check(
        text.includes("To make it visible later, use Make visible in the vendor's More menu."),
        `${w}px: the keep-hidden help text points at Make visible`,
        text.slice(text.indexOf('The stall stays'), text.indexOf('The stall stays') + 120),
      );
      await page.screenshot({ path: join(OUT, `admin-kyc-approve-keep-hidden-${w}.png`) });
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      check(
        errors.length === 0,
        `${w}px: no page or console errors`,
        errors.join(' | ').slice(0, 200),
      );
      await context.close();
      check(
        (await statusOf(row.id)) === 'pending_review',
        `${w}px: cancelled, the stall did not move`,
      );
    }

    // A3: Uche Suya Spot's seeded owner ID answer opens as the placeholder image.
    const uche = all.find((v) => v.vendor_name === 'Uche Suya Spot');
    for (const w of [1280, 360]) {
      const { context, page, errors } = await open(
        browser,
        w,
        `/vendors/${uche.vendor_id}?tab=kyc`,
      );
      await page.screenshot({ path: join(OUT, `admin-kyc-uche-files-${w}.png`), fullPage: true });
      const [popup] = await Promise.all([
        context.waitForEvent('page', { timeout: 30_000 }),
        page.getByRole('button', { name: 'nin.jpg' }).first().click(),
      ]);
      const resp = await popup.waitForResponse(
        (r) => r.url().includes('/storage/v1/object/sign/vendor-kyc/'),
        {
          timeout: 30_000,
        },
      );
      await popup.waitForLoadState('load').catch(() => {});
      check(
        resp.status() === 200 && (resp.headers()['content-type'] ?? '').startsWith('image/jpeg'),
        `${w}px: Uche Suya Spot's owner ID file opens (the seeded placeholder)`,
        `HTTP ${resp.status()} ${resp.headers()['content-type']} ${resp.url().split('?')[0].split('/vendor-kyc/')[1]}`,
      );
      await popup.screenshot({ path: join(OUT, `admin-kyc-uche-file-opened-${w}.png`) });
      check(
        errors.length === 0,
        `${w}px: no page or console errors`,
        errors.join(' | ').slice(0, 200),
      );
      await context.close();
    }
  }
} finally {
  await browser.close();
  for (const id of created) {
    try {
      await del('audit_log', `entity_id=eq.${id}`);
      await del('vendors', `id=eq.${id}`);
    } catch (e) {
      console.log(`   cleanup failed for ${id}: ${e.message}`);
      failures++;
    }
  }
  if (created.length) {
    await del(
      'notification_log',
      `payload->>body=like.*${encodeURIComponent('QA Fix2 Apps')}*`,
    ).catch(() => {});
    const left = await get(`vendors?name=like.${encodeURIComponent('QA Fix2 Apps')}*&select=id`);
    const notes = await get(
      `notification_log?payload->>body=like.*${encodeURIComponent('QA Fix2 Apps')}*&select=id`,
    );
    check(
      left.length === 0 && notes.length === 0,
      'cleanup: no QA Fix2 Apps stall or notification left',
      `${left.length} stalls, ${notes.length} notifications`,
    );
  }
}

console.log(failures ? `\n${failures} check(s) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
