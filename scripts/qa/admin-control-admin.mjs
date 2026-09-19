#!/usr/bin/env node
/**
 * Admin-control build, Wave B — Admin-Apps (U1–U8) proved in a real browser,
 * signed in as the QA admin, against a running admin dev server.
 *
 *   node scripts/qa/login.mjs --base http://localhost:3083   # once, writes .qa/state.json
 *   node scripts/qa/admin-control-admin.mjs --base http://localhost:3083
 *   node scripts/qa/admin-control-admin.mjs --base ... --only edits
 *
 * shots  Every changed screen at 360 and 1280, into
 *        docs/admin-control-build/reports/admin/. The width check compares
 *        documentElement.scrollWidth with the viewport width THIS script set,
 *        never with window.innerWidth: under mobile emulation the window grows
 *        to fit its content, so the innerWidth check can never fail (contract,
 *        "Harness note for both wave-B agents").
 *
 * edits  One setting of every editor kind changed through the UI as the QA
 *        admin and put back, each read through the service role in between so
 *        the proof is what landed in the row, not what the screen said:
 *
 *          email + clearing   admin.support_email  "" -> an address -> ""
 *          integer + clearing orders.max_active_per_customer  "" -> 2 -> ""
 *          choice             billing.default_mode
 *          date               market.eke_epoch_date
 *          money list         payments.topup_presets_kobo
 *          checklist (live)   billing.locked_features_when_lapsed
 *          checklist (inline) referral.qualifying_order_types, from /referrals
 *          boolean            referral.enabled, from /referrals
 *          read-only          billing.vendor_feature_keys offers no editor
 *
 *        Every value is restored in a `finally`, and the restore is asserted.
 *
 * Exit 0 when every check passes.
 */
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3083' },
    only: { type: 'string', default: 'shots,opens,edits' },
  },
  strict: true,
});
const steps = new Set(args.only.split(',').map((s) => s.trim()));
const OUT = join(root, 'docs/admin-control-build/reports/admin');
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
const SRV = env.SUPABASE_SERVICE_ROLE_KEY;
const svc = { apikey: SRV, authorization: `Bearer ${SRV}`, 'content-type': 'application/json' };

/** The row as the database holds it — never as the screen reports it. */
async function readSetting(key) {
  const r = await fetch(`${U}/rest/v1/admin_settings?key=eq.${key}&select=value`, { headers: svc });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(`read ${key}: ${JSON.stringify(j).slice(0, 200)}`);
  return j[0]?.value;
}

/** Only ever used to put a value back if the UI could not. */
async function restoreSetting(key, value) {
  const r = await fetch(`${U}/rest/v1/admin_settings?key=eq.${key}`, {
    method: 'PATCH',
    headers: { ...svc, prefer: 'return=minimal' },
    body: JSON.stringify({ value }),
  });
  if (!r.ok) throw new Error(`restore ${key}: ${(await r.text()).slice(0, 200)}`);
}

async function firstRow(path) {
  const r = await fetch(`${U}/rest/v1/${path}`, { headers: svc });
  const j = await r.json();
  return Array.isArray(j) ? (j[0] ?? null) : null;
}

const HIDE_DEV = 'nextjs-portal { display: none !important; }';
const VIEWPORTS = { 360: { width: 360, height: 800 }, 1280: { width: 1280, height: 900 } };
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
  await page.waitForTimeout(700);
  return { context, page, errors };
}

/**
 * The width the page really needs, against the width THIS script asked for.
 * `window.innerWidth` is not the comparison: under mobile emulation the window
 * widens to whatever the document needs, so scrollWidth <= innerWidth is true
 * however wide the content is, and the check can never fail.
 */
async function overflow(page, width) {
  return page
    .evaluate(() => document.documentElement.scrollWidth)
    .then((sw) => ({
      scrollWidth: sw,
      viewport: width,
      ok: sw <= width,
    }));
}

async function shoot(page, width, name) {
  const file = join(OUT, `${name}-${width}.png`);
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

// ---------------------------------------------------------------------------
// Driving the settings editor
// ---------------------------------------------------------------------------

const GROUP_OF = {
  'admin.support_email': 'support',
  'orders.max_active_per_customer': 'timings',
  'billing.default_mode': 'billing',
  'billing.locked_features_when_lapsed': 'billing',
  'billing.vendor_feature_keys': 'billing',
  'market.eke_epoch_date': 'market',
  'payments.topup_presets_kobo': 'payments',
};

/** Open one setting's editor from /settings and return the dialog locator. */
async function openEditor(page, key) {
  const group = GROUP_OF[key];
  await page.goto(`${args.base}/settings?tab=${group}`, {
    waitUntil: 'networkidle',
    timeout: 120_000,
  });
  await page.addStyleTag({ content: HIDE_DEV }).catch(() => {});
  const row = page.locator(`[id="${key}"]`);
  await row.waitFor({ state: 'visible', timeout: 30_000 });
  await row.scrollIntoViewIfNeeded();
  await row.getByRole('button', { name: /^(Edit|See) / }).click();
  const dialog = editorDialog(page);
  await dialog.waitFor({ state: 'visible', timeout: 15_000 });
  return dialog;
}

/**
 * The editor dialog, not the toast. A toast is `role="dialog"` too, so
 * `getByRole('dialog')` matches two things the moment a save succeeds.
 */
function editorDialog(page) {
  return page.locator('[data-slot="dialog-content"]');
}

/**
 * Show the rest of the referral programme. The button says "Hide the rest" once
 * it is open, and a save leaves it open, so this has to look before it clicks.
 */
async function openProgramme(page) {
  const opener = page.getByRole('button', { name: /Set up the programme/ });
  if (await opener.isVisible().catch(() => false)) {
    await opener.click();
    await page.waitForTimeout(400);
  }
}

async function save(page, dialog) {
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await dialog.waitFor({ state: 'hidden', timeout: 30_000 });
  // The action revalidates; give the server component time to come back.
  await page.waitForTimeout(1500);
}

const browser = await chromium.launch();
/**
 * key -> the value the row held before this run touched it. Nothing is ever
 * removed: the `finally` puts every original back and asserts it landed, so a
 * run that dies half way cannot leave the next run a baseline it would then
 * faithfully "restore" to.
 */
const touched = new Map();

try {
  // -------------------------------------------------------------------------
  // shots
  // -------------------------------------------------------------------------
  if (steps.has('shots')) {
    const order = await firstRow(
      'admin_orders?status=in.(vendor_pending,vendor_accepted,preparing,ready_for_pickup)&select=id,ref&limit=1',
    );
    const disputed = await firstRow('admin_orders?status=eq.disputed&select=id,ref&limit=1');
    const vendor = await firstRow('admin_vendors?select=id,name&limit=1');
    const runner = await firstRow('runners?select=user_id&limit=1');

    const screens = [
      ['settings', '/settings'],
      ['settings-billing', '/settings?tab=billing'],
      ['settings-referrals', '/settings?tab=referrals'],
      ['settings-market', '/settings?tab=market'],
      ['settings-disputes', '/settings?tab=disputes'],
      ['settings-timings', '/settings?tab=timings'],
      ['referrals', '/referrals'],
      ['plans', '/plans'],
      ['runners', '/runners'],
      vendor && ['vendor-account', `/vendors/${vendor.id}?tab=account`],
      runner && ['runner-billing', `/runners/${runner.user_id}?tab=billing`],
      order && ['order', `/orders/${order.id}`],
      disputed && ['order-disputed', `/orders/${disputed.id}`],
    ].filter(Boolean);

    for (const w of [1280, 360]) {
      console.log(`\nshots @ ${w}`);
      for (const [name, path] of screens) {
        const { context, page, errors } = await open(browser, w, path);
        const m = await overflow(page, w);
        check(
          m.ok,
          `${w}px ${name}: the page does not scroll sideways`,
          `scrollWidth ${m.scrollWidth} vs the ${m.viewport}px viewport`,
        );
        check(errors.length === 0, `${w}px ${name}: no console or page errors`, errors.join(' | '));
        await shoot(page, w, name);
        await context.close();
      }
    }
  }

  // -------------------------------------------------------------------------
  // opens — the screens that only exist once something is open
  // -------------------------------------------------------------------------
  if (steps.has('opens')) {
    console.log('\nshots of what opens');
    for (const w of [1280, 360]) {
      // The referral programme, expanded.
      {
        const { context, page } = await open(browser, w, '/referrals');
        await page.getByRole('button', { name: /Set up the programme/ }).click();
        await page.waitForTimeout(500);
        const m = await overflow(page, w);
        check(
          m.ok,
          `${w}px referrals (programme open): no sideways scroll`,
          `scrollWidth ${m.scrollWidth} vs ${m.viewport}px`,
        );
        await shoot(page, w, 'referrals-programme');
        await context.close();
      }
      // A checklist editor, open.
      {
        const { context, page } = await open(browser, w, '/settings?tab=billing');
        const row = page.locator('[id="billing.locked_features_when_lapsed"]');
        await row.scrollIntoViewIfNeeded();
        await row.getByRole('button', { name: /^Edit / }).click();
        await page.waitForTimeout(700);
        await shoot(page, w, 'editor-checklist');
        const m = await overflow(page, w);
        check(
          m.ok,
          `${w}px checklist editor: no sideways scroll`,
          `scrollWidth ${m.scrollWidth} vs ${m.viewport}px`,
        );
        await context.close();
      }
      // The read-only feature universe.
      {
        const { context, page } = await open(browser, w, '/settings?tab=billing');
        const row = page.locator('[id="billing.vendor_feature_keys"]');
        await row.scrollIntoViewIfNeeded();
        await row.getByRole('button', { name: /^See / }).click();
        await page.waitForTimeout(700);
        await shoot(page, w, 'editor-read-only');
        await context.close();
      }
      // The plan editor.
      {
        const { context, page } = await open(browser, w, '/plans');
        await page.getByRole('button', { name: 'New plan' }).click();
        await page.waitForTimeout(700);
        await page
          .getByRole('combobox')
          .first()
          .selectOption?.('runner')
          .catch(() => {});
        await shoot(page, w, 'plan-dialog');
        await context.close();
      }
      // The cancel dialog, with K5's repayment line when the order has one.
      {
        const o = await firstRow(
          'admin_orders?status=in.(vendor_pending,vendor_accepted,preparing,ready_for_pickup)&select=id&limit=1',
        );
        if (o) {
          const { context, page } = await open(browser, w, `/orders/${o.id}`);
          const menu = page.getByRole('button', { name: /Actions|More/ }).first();
          if (await menu.isVisible().catch(() => false)) {
            await menu.click();
            const item = page.getByRole('menuitem', { name: /Cancel order/ });
            if (await item.isVisible().catch(() => false)) {
              await item.click();
              // Wait for the preview itself, not for a guess at how long the
              // RPC takes: a screenshot of three skeletons proves nothing.
              const money = page.getByText('Refund to the customer', { exact: false });
              await money.first().waitFor({ state: 'visible', timeout: 30_000 });
              await page.waitForTimeout(400);
              check(true, `${w}px cancel dialog: the preview arrived and is shown`);
              await shoot(page, w, 'cancel-dialog');
            }
          }
          await context.close();
        }
      }
      // The dispute dialog.
      {
        const d = await firstRow('admin_orders?status=eq.disputed&select=id&limit=1');
        if (d) {
          const { context, page } = await open(browser, w, `/orders/${d.id}`);
          const menu = page.getByRole('button', { name: /Actions|More/ }).first();
          if (await menu.isVisible().catch(() => false)) {
            await menu.click();
            const item = page.getByRole('menuitem', { name: /Resolve dispute/ });
            if (await item.isVisible().catch(() => false)) {
              await item.click();
              await page.waitForTimeout(500);
              await page
                .getByRole('radio', { name: /Cancelled/ })
                .click()
                .catch(() => {});
              const money = page.getByText('What closing this as cancelled pays', {
                exact: false,
              });
              await money.first().waitFor({ state: 'visible', timeout: 30_000 });
              await page
                .getByText('Refund to the customer', { exact: false })
                .first()
                .waitFor({ state: 'visible', timeout: 30_000 });
              await page.waitForTimeout(400);
              check(true, `${w}px dispute dialog: the split preview arrived and is shown`);
              await shoot(page, w, 'dispute-dialog');
            }
          }
          await context.close();
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // edits — every editor kind, through the UI, put back
  // -------------------------------------------------------------------------
  if (steps.has('edits')) {
    console.log('\nedits — as the QA admin, through the UI');
    const { context, page, errors } = await open(browser, 1280, '/settings');

    // --- email, and clearing a key ------------------------------------------
    {
      const key = 'admin.support_email';
      const before = await readSetting(key);
      touched.set(key, before);
      check(before === '', `${key} ships empty`, JSON.stringify(before));

      // The sidebar draws no Support link while it is empty. Counted as mailto:
      // links, because "Support & brand" appears on the Needs-the-owner rows too.
      const mailto = () => page.locator('a[href^="mailto:"]');
      check(
        (await mailto().count()) === 0,
        'the sidebar has no mailto link at all while both contacts are empty',
      );

      let dialog = await openEditor(page, key);
      await dialog.getByRole('textbox').first().fill('ops@errand.qa');
      await save(page, dialog);
      const after = await readSetting(key);
      check(after === 'ops@errand.qa', `${key} saved as typed`, JSON.stringify(after));

      await page.reload({ waitUntil: 'networkidle' });
      check(
        (await mailto().count()) === 1,
        'the sidebar draws one mailto link once the setting has a value',
      );
      const href = await mailto().first().getAttribute('href');
      check(href === 'mailto:ops@errand.qa', 'the link writes to the address in the setting', href);

      // Put it back by EMPTYING it through the editor — the DB-2 finding: a JSON
      // null cannot clear a setting, so the editor must send "".
      dialog = await openEditor(page, key);
      await dialog.getByRole('textbox').first().fill('');
      await save(page, dialog);
      const restored = await readSetting(key);
      check(restored === '', `${key} cleared from the editor, as ""`, JSON.stringify(restored));

      await page.reload({ waitUntil: 'networkidle' });
      check((await mailto().count()) === 0, 'clearing it hides the link again');
    }

    // --- integer with an empty meaning --------------------------------------
    {
      const key = 'orders.max_active_per_customer';
      const before = await readSetting(key);
      touched.set(key, before);
      check(before === '', `${key} ships empty (no limit)`, JSON.stringify(before));

      let dialog = await openEditor(page, key);
      await dialog.getByRole('textbox').first().fill('2');
      await save(page, dialog);
      check((await readSetting(key)) === 2, `${key} saved as a number`);

      dialog = await openEditor(page, key);
      await dialog.getByRole('textbox').first().fill('');
      await save(page, dialog);
      const restored = await readSetting(key);
      check(restored === '', `${key} emptied again, as "" not null`, JSON.stringify(restored));
    }

    // --- choice --------------------------------------------------------------
    {
      const key = 'billing.default_mode';
      const before = await readSetting(key);
      touched.set(key, before);
      let dialog = await openEditor(page, key);
      await dialog.getByRole('combobox').first().selectOption('subscription');
      await save(page, dialog);
      check((await readSetting(key)) === 'subscription', `${key} saved from the choice list`);

      dialog = await openEditor(page, key);
      await dialog.getByRole('combobox').first().selectOption(String(before));
      await save(page, dialog);
      check((await readSetting(key)) === before, `${key} put back`, JSON.stringify(before));
    }

    // --- date ----------------------------------------------------------------
    {
      const key = 'market.eke_epoch_date';
      const before = await readSetting(key);
      touched.set(key, before);
      let dialog = await openEditor(page, key);
      await dialog.locator('input[type="date"]').fill('2026-09-13');
      await save(page, dialog);
      check((await readSetting(key)) === '2026-09-13', `${key} saved from the date field`);

      dialog = await openEditor(page, key);
      await dialog.locator('input[type="date"]').fill(String(before));
      await save(page, dialog);
      check((await readSetting(key)) === before, `${key} put back`, JSON.stringify(before));
    }

    // --- money list ----------------------------------------------------------
    {
      const key = 'payments.topup_presets_kobo';
      const before = await readSetting(key);
      touched.set(key, before);
      let dialog = await openEditor(page, key);
      const boxes = dialog.getByRole('textbox');
      await boxes.first().fill('1500');
      await save(page, dialog);
      const after = await readSetting(key);
      check(
        Array.isArray(after) && after[0] === 150000,
        `${key} saved in kobo from naira typed in the list`,
        JSON.stringify(after),
      );

      dialog = await openEditor(page, key);
      await dialog
        .getByRole('textbox')
        .first()
        .fill(String((before?.[0] ?? 100000) / 100));
      await save(page, dialog);
      check(
        JSON.stringify(await readSetting(key)) === JSON.stringify(before),
        `${key} put back`,
        JSON.stringify(before),
      );
    }

    // --- checklist out of the live feature universe --------------------------
    {
      const key = 'billing.locked_features_when_lapsed';
      const before = await readSetting(key);
      touched.set(key, before);
      let dialog = await openEditor(page, key);
      const boxes = await dialog.getByRole('checkbox').count();
      check(
        boxes >= 10,
        'the lock list ticks out of the live vendor feature keys',
        `${boxes} keys`,
      );
      await dialog.getByRole('checkbox', { name: 'Analytics' }).click();
      await save(page, dialog);
      const after = await readSetting(key);
      check(
        Array.isArray(after) && !after.includes('analytics') && after.includes('branding'),
        `${key} saved with analytics unticked`,
        JSON.stringify(after),
      );

      dialog = await openEditor(page, key);
      await dialog.getByRole('checkbox', { name: 'Analytics' }).click();
      await save(page, dialog);
      const restored = await readSetting(key);
      check(
        JSON.stringify([...restored].sort()) === JSON.stringify([...before].sort()),
        `${key} put back`,
        JSON.stringify(restored),
      );
    }

    // --- the read-only feature universes -------------------------------------
    {
      const dialog = await openEditor(page, 'billing.vendor_feature_keys');
      const saves = await dialog.getByRole('button', { name: 'Save', exact: true }).count();
      check(saves === 0, 'a feature universe offers no editor at all');
      const text = await dialog.textContent();
      check(
        /changes with a migration/.test(text ?? ''),
        'and says why, instead of calling it a credential',
      );
      await dialog.getByRole('button', { name: 'Close', exact: true }).first().click();
      await dialog.waitFor({ state: 'hidden', timeout: 10_000 });
    }

    // --- the red credential alert is gone ------------------------------------
    {
      await page.goto(`${args.base}/settings`, { waitUntil: 'networkidle' });
      const body = (await page.locator('body').textContent()) ?? '';
      check(
        !/rotate whatever it held/.test(body),
        'the "delete these credentials" alert is gone from Settings',
      );
      check(
        /Needs the owner/.test(body),
        'the "Needs the owner" panel is at the top of Settings instead',
      );
    }

    check(errors.length === 0, 'no console or page errors while editing', errors.join(' | '));
    await context.close();

    // --- the programme card edits the same keys ------------------------------
    {
      console.log('\nedits — the referral programme card');
      const { context: c2, page: p2, errors: e2 } = await open(browser, 1280, '/referrals');
      await openProgramme(p2);

      // boolean, from the card
      {
        const key = 'referral.enabled';
        const before = await readSetting(key);
        touched.set(key, before);
        const row = p2.locator(`[id="${key}"]`);
        await row.scrollIntoViewIfNeeded();
        await row.getByRole('button', { name: /^Edit / }).click();
        let dialog = editorDialog(p2);
        await dialog.waitFor({ state: 'visible' });
        await dialog.getByRole('switch').click();
        await save(p2, dialog);
        check((await readSetting(key)) === false, 'the programme switched off from /referrals');
        const heading = (await p2.locator('body').textContent()) ?? '';
        check(/hides the share card/.test(heading), 'and the card says what that does');

        await openProgramme(p2);
        await row.scrollIntoViewIfNeeded();
        await row.getByRole('button', { name: /^Edit / }).click();
        dialog = editorDialog(p2);
        await dialog.waitFor({ state: 'visible' });
        await dialog.getByRole('switch').click();
        await save(p2, dialog);
        check((await readSetting(key)) === true, 'and switched back on');
      }

      // inline checklist, from the card
      {
        const key = 'referral.qualifying_order_types';
        const before = await readSetting(key);
        touched.set(key, before);
        await openProgramme(p2);
        const row = p2.locator(`[id="${key}"]`);
        await row.scrollIntoViewIfNeeded();
        await row.getByRole('button', { name: /^Edit / }).click();
        let dialog = editorDialog(p2);
        await dialog.waitFor({ state: 'visible' });
        await dialog.getByRole('checkbox', { name: /custom errand/i }).click();
        await save(p2, dialog);
        const after = await readSetting(key);
        check(
          Array.isArray(after) && after.length === 1 && after[0] === 'vendor_order',
          'the qualifying-order checklist saved from /referrals',
          JSON.stringify(after),
        );

        await openProgramme(p2);
        await row.scrollIntoViewIfNeeded();
        await row.getByRole('button', { name: /^Edit / }).click();
        dialog = editorDialog(p2);
        await dialog.waitFor({ state: 'visible' });
        await dialog.getByRole('checkbox', { name: /custom errand/i }).click();
        await save(p2, dialog);
        const restored = await readSetting(key);
        check(
          JSON.stringify([...restored].sort()) === JSON.stringify([...before].sort()),
          'and put back',
          JSON.stringify(restored),
        );
      }

      check(e2.length === 0, 'no console or page errors on /referrals', e2.join(' | '));
      await c2.close();
    }
  }
} catch (err) {
  console.error(`\n✗ ${err.stack || err.message}`);
  failures++;
} finally {
  // Anything the UI failed to put back goes back through the service role, so
  // the shared project is left exactly as it was found.
  for (const [key, value] of touched) {
    try {
      const now = await readSetting(key);
      if (JSON.stringify(now) !== JSON.stringify(value)) {
        await restoreSetting(key, value);
        console.log(`   put ${key} back to ${JSON.stringify(value)} (service role)`);
      }
      const back = await readSetting(key);
      check(
        JSON.stringify(back) === JSON.stringify(value),
        `${key} is exactly as this run found it`,
        JSON.stringify(back),
      );
    } catch (e) {
      console.error(`   COULD NOT RESTORE ${key}: ${e.message}`);
      failures++;
    }
  }
  await browser.close();
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
