#!/usr/bin/env node
/**
 * Fix-second build, Apps — vendor-pwa proofs for A5, A2 and the vendor side of
 * A3, in a real browser with real owner sessions, against a running dev server.
 *
 *   node scripts/qa/fix2-apps-vendor.mjs --base http://localhost:3066
 *   node scripts/qa/fix2-apps-vendor.mjs --base ... --only a5
 *
 * a5  As Nkechi's Pot's owner (subscription lapsed): the lapse banner at 360
 *     puts Renew under the text, and at 1280 beside it; the page never scrolls
 *     sideways. Screenshots.
 *
 * a2  As Uche Suya Spot's owner (KYC `changes_requested`, so the wizard is
 *     editable):
 *       1. tapping through every step with the step tabs and Next, changing
 *          nothing, writes no `kyc.answer_saved` audit row and moves no
 *          `vendor_kyc_answers.updated_at`;
 *       2. changing the shop address and pressing Next, then leaving the step
 *          again while that save is still queued behind the previews'
 *          signed-URL actions, writes exactly one row, and only the address
 *          answer moves;
 *       3. leaving that step again unchanged writes nothing more (the wizard
 *          compares against the value it just saved, not the one it loaded).
 *     The address answer is then put back to its original value and
 *     `updated_at` through the service role. The one audit row step 2 wrote
 *     stays: it records a real save.
 *
 * a3  Same session: the owner ID and shop photo steps draw the seeded answer
 *     inline from its signed URL (the placeholder the A3 repair uploaded),
 *     where before the repair they said "We could not show this file".
 *
 * names (not in the default set: --only names)
 *     As Oyeagu Provisions' owner: the stock list carries the repaired names
 *     ("Indomie (carton of 40)", "Detergent (1kg)") and the Add item form
 *     suggests "Rice (5kg)" (360, 1280).
 *
 * Screenshots go to docs/fix-second-build/reports/apps/. Exit 0 when every
 * check passes.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://localhost:3066' },
    only: { type: 'string', default: 'a5,a2,a3' },
  },
  strict: true,
});
const steps = new Set(args.only.split(',').map((s) => s.trim()));
const OUT = join(root, 'docs/fix-second-build/reports/apps');
mkdirSync(OUT, { recursive: true });
const SCRATCH = join(root, '.qa/fix2-apps');
mkdirSync(SCRATCH, { recursive: true });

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

const credsFile = JSON.parse(readFileSync(join(root, '.qa/vendor-credentials.json'), 'utf8'));
const allCreds = [credsFile, ...(credsFile.others ?? [])];
const credsFor = (name) => {
  const c = allCreds.find((x) => x.vendor_name === name);
  if (!c) throw new Error(`no QA login for ${name}`);
  return c;
};

/** The same cookie encoding as scripts/qa/vendor-login.mjs; signs in, rotates nothing. */
async function stateFor(creds) {
  const r = await fetch(`${U}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: ANON },
    body: JSON.stringify({ email: creds.email, password: creds.password }),
  });
  const session = await r.json();
  if (!session.access_token) throw new Error(`sign-in failed for ${creds.email}`);
  const cookieName = `sb-${new URL(U).hostname.split('.')[0]}-auth-token`;
  const value = 'base64-' + Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const cookies = [];
  if (encodeURIComponent(value).length <= 3180) cookies.push({ name: cookieName, value });
  else
    for (let i = 0, n = 0; i < value.length; i += 3180, n++)
      cookies.push({ name: `${cookieName}.${n}`, value: value.slice(i, i + 3180) });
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
  const file = join(SCRATCH, `vendor-state-${creds.vendor_id}.json`);
  writeFileSync(file, JSON.stringify(state));
  return file;
}

const HIDE_DEV = 'nextjs-portal { display: none !important; }';
const VIEWPORTS = { 360: { width: 360, height: 780 }, 1280: { width: 1280, height: 900 } };

async function open(browser, width, statePath, path) {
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
  await page.waitForTimeout(900);
  return { context, page, errors };
}

const browser = await chromium.launch();
try {
  // --- A5 -----------------------------------------------------------------
  if (steps.has('a5')) {
    console.log("\nA5 - the lapse banner (as Nkechi's Pot's owner)");
    const file = await stateFor(credsFor("Nkechi's Pot"));
    for (const w of [360, 1280]) {
      const { context, page, errors } = await open(browser, w, file, '/');
      const banner = page.locator('[data-slot="lapse-banner"]');
      await banner.waitFor({ timeout: 30_000 });
      const box = await banner.evaluate((el) => {
        const text = el.querySelector('p').parentElement.getBoundingClientRect();
        const btn = el.querySelector('a').getBoundingClientRect();
        const b = el.getBoundingClientRect();
        return {
          textBottom: Math.round(text.bottom),
          textTop: Math.round(text.top),
          textWidth: Math.round(text.width),
          btnTop: Math.round(btn.top),
          btnLeft: Math.round(btn.left),
          textLeft: Math.round(text.left),
          height: Math.round(b.height),
          doc: document.documentElement.scrollWidth,
          inner: window.innerWidth,
        };
      });
      if (w === 360) {
        check(
          box.btnTop >= box.textBottom && box.btnLeft === box.textLeft,
          '360px: Renew sits under the text, lined up with it',
          `text ${box.textTop}-${box.textBottom} (${box.textWidth}px wide), button top ${box.btnTop}, left ${box.btnLeft} vs text ${box.textLeft}, banner ${box.height}px tall`,
        );
      } else {
        check(
          box.btnTop < box.textBottom,
          '1280px: Renew sits beside the text',
          `text ${box.textTop}-${box.textBottom}, button top ${box.btnTop}, banner ${box.height}px tall`,
        );
      }
      check(
        box.doc <= box.inner,
        `${w}px: the page does not scroll sideways`,
        `${box.doc}/${box.inner}`,
      );
      check(
        errors.length === 0,
        `${w}px: no page or console errors`,
        errors.join(' | ').slice(0, 200),
      );
      await page.screenshot({ path: join(OUT, `vendor-lapse-banner-${w}.png`) });
      await context.close();
    }
  }

  // --- A2 and A3 ------------------------------------------------------------
  if (steps.has('a2') || steps.has('a3')) {
    const uche = credsFor('Uche Suya Spot');
    const file = await stateFor(uche);
    const answers = async () =>
      Object.fromEntries(
        (
          await get(
            `vendor_kyc_answers?vendor_id=eq.${uche.vendor_id}&select=requirement_key,value,updated_at`,
          )
        ).map((a) => [a.requirement_key, a]),
      );
    const auditIds = async () =>
      (
        await get(
          `vendor_audit_log?vendor_id=eq.${uche.vendor_id}&action=eq.kyc.answer_saved&select=id,meta,created_at&order=created_at.asc`,
        )
      ).map((r) => r);
    const waitAudit = async (n, ms = 15_000) => {
      const until = Date.now() + ms;
      let rows = await auditIds();
      while (rows.length < n && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 700));
        rows = await auditIds();
      }
      return rows;
    };

    if (steps.has('a2')) {
      console.log("\nA2 - the wizard saves only what changed (as Uche Suya Spot's owner)");
      const before = await answers();
      const auditBefore = await auditIds();
      const [kyc] = await get(`vendor_kyc?vendor_id=eq.${uche.vendor_id}&select=status`);
      check(
        kyc.status === 'changes_requested',
        'Uche Suya Spot KYC is changes_requested (editable)',
        kyc.status,
      );
      writeFileSync(join(SCRATCH, 'uche-answers-before-a2.json'), JSON.stringify(before, null, 2));

      const { context, page, errors } = await open(browser, 1280, file, '/onboarding');
      const tabs = page.locator('[role="tablist"][aria-label="Steps"] [role="tab"]');
      const count = await tabs.count();
      // 1. Every step by its tab, then Next through all of them, then Review.
      for (let i = 0; i < count; i++) {
        await tabs.nth(i).click();
        await page.waitForTimeout(350);
      }
      await tabs.nth(0).click();
      await page.waitForTimeout(350);
      for (let i = 0; i < count - 1; i++) {
        await page.getByRole('button', { name: 'Next', exact: true }).click();
        await page.waitForTimeout(350);
      }
      await page.waitForTimeout(4000);
      const auditAfterBrowse = await auditIds();
      const afterBrowse = await answers();
      const moved = Object.keys(before).filter(
        (k) => before[k].updated_at !== afterBrowse[k]?.updated_at,
      );
      check(
        auditAfterBrowse.length === auditBefore.length,
        `${count - 1} step tabs, Review and ${count - 2} Nexts with nothing changed: no kyc.answer_saved row`,
        `${auditBefore.length} -> ${auditAfterBrowse.length}`,
      );
      check(moved.length === 0, 'and no answer updated_at moved', JSON.stringify(moved));

      // 2. Change the address and leave the step, then come straight back and
      //    leave it again while that save is still queued. Next.js runs server
      //    actions one at a time and the file previews' signed-URL actions are
      //    ahead of it, so the save can take many seconds to land; the second
      //    departure must not send it again.
      const original = before.address.value;
      await page.locator('[role="tab"][title="Shop address"]').click();
      const field = page.locator('#kyc-address');
      await field.waitFor();
      await field.fill(`${original} (QA fix2 A2)`);
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await page.locator('[role="tab"][title="Shop address"]').click();
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      const auditAfterChange = await waitAudit(auditBefore.length + 1, 120_000);
      await page.waitForTimeout(20_000);
      const auditSettled = await auditIds();
      const afterChange = await answers();
      const movedNow = Object.keys(before).filter(
        (k) => before[k].updated_at !== afterChange[k]?.updated_at,
      );
      const newRows = auditSettled.slice(auditBefore.length);
      check(
        newRows.length === 1 && newRows[0].meta?.key === 'address',
        'changing the address and leaving the step twice (the second while the save is queued) writes exactly one row, for address',
        `${auditBefore.length} -> ${auditSettled.length} ${JSON.stringify(newRows.map((r) => r.meta))}`,
      );
      check(
        movedNow.length === 1 &&
          movedNow[0] === 'address' &&
          afterChange.address.value === `${original} (QA fix2 A2)`,
        'only the address answer moved, to the new value',
        JSON.stringify(movedNow),
      );
      void auditAfterChange;

      // 3. Leave it again unchanged.
      await page.locator('[role="tab"][title="Shop address"]').click();
      await page.waitForTimeout(400);
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await page.locator('[role="tab"][title="Business name"]').click();
      await page.waitForTimeout(20_000);
      const auditAfterRevisit = await auditIds();
      check(
        auditAfterRevisit.length === auditSettled.length,
        'leaving the saved step again unchanged writes nothing more',
        `${auditSettled.length} -> ${auditAfterRevisit.length}`,
      );
      check(errors.length === 0, 'no page or console errors', errors.join(' | ').slice(0, 200));
      await context.close();

      // Put the address back as it was (the table has no triggers, so updated_at
      // is exactly what is written).
      const r = await fetch(
        `${U}/rest/v1/vendor_kyc_answers?vendor_id=eq.${uche.vendor_id}&requirement_key=eq.address`,
        {
          method: 'PATCH',
          headers: { ...svc, prefer: 'return=minimal' },
          body: JSON.stringify({ value: original, updated_at: before.address.updated_at }),
        },
      );
      const restored = await answers();
      check(
        r.ok &&
          restored.address.value === original &&
          new Date(restored.address.updated_at).getTime() ===
            new Date(before.address.updated_at).getTime(),
        'address put back to its original value and updated_at',
        `${JSON.stringify(restored.address.value)} ${restored.address.updated_at}`,
      );
      const [kycAfter] = await get(`vendor_kyc?vendor_id=eq.${uche.vendor_id}&select=status`);
      check(kycAfter.status === 'changes_requested', 'KYC status unchanged', kycAfter.status);
    }

    if (steps.has('a3')) {
      console.log("\nA3 - the seeded KYC files draw inline (as Uche Suya Spot's owner)");
      for (const w of [360, 1280]) {
        for (const [titlePrefix, key] of [
          ['Owner ID', 'owner_id_document'],
          ['Photo of your shop', 'shop_photo'],
        ]) {
          const { context, page, errors } = await open(browser, w, file, '/onboarding');
          await page.locator(`[role="tab"][title^="${titlePrefix}"]`).click();
          const img = page.locator(
            `img[src*="/storage/v1/object/sign/vendor-kyc/"][src*="/${key}/"]`,
          );
          await img.waitFor({ timeout: 30_000 }).catch(() => {});
          const loaded = (await img.count())
            ? await img.first().evaluate(async (el) => {
                if (!el.complete)
                  await new Promise((r) => el.addEventListener('load', r, { once: true }));
                return { w: el.naturalWidth, h: el.naturalHeight };
              })
            : null;
          const failedLine = await page.getByText('We could not show this file').count();
          check(
            loaded && loaded.w === 640 && loaded.h === 400 && failedLine === 0,
            `${w}px ${key}: the seeded answer draws inline (the 640x400 placeholder)`,
            loaded ? `${loaded.w}x${loaded.h}` : 'no image',
          );
          check(
            errors.length === 0,
            `${w}px ${key}: no page or console errors`,
            errors.join(' | ').slice(0, 200),
          );
          if (key === 'owner_id_document')
            await page.screenshot({
              path: join(OUT, `vendor-kyc-seeded-file-${w}.png`),
              fullPage: w === 360,
            });
          await context.close();
        }
      }
    }
  }

  // --- A3 names: the stall's own stock list and the Add item form ----------
  if (steps.has('names')) {
    console.log("\nA3 - renamed stock and the form's placeholder (as Oyeagu Provisions' owner)");
    const file = await stateFor(credsFor('Oyeagu Provisions'));
    for (const w of [360, 1280]) {
      const { context, page, errors } = await open(browser, w, file, '/inventory');
      const text = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
      check(
        text.includes('Indomie (carton of 40)') &&
          text.includes('Detergent (1kg)') &&
          !text.includes('·  1kg'),
        `${w}px: the stock list carries the repaired names`,
      );
      await page.screenshot({ path: join(OUT, `vendor-inventory-names-${w}.png`) });
      await page.getByRole('button', { name: 'Add item' }).first().click();
      const name = page.locator('input[name="name"]');
      await name.waitFor({ timeout: 20_000 });
      const placeholder = await name.getAttribute('placeholder');
      check(
        placeholder === 'Rice (5kg)',
        `${w}px: the Add item form suggests "Rice (5kg)"`,
        placeholder ?? '',
      );
      await page.screenshot({ path: join(OUT, `vendor-inventory-add-placeholder-${w}.png`) });
      // The viewport width we set, not `window.innerWidth`: under mobile
      // emulation the layout viewport grows to fit overflowing content, so the
      // old comparison could never fail (admin-control build, harness note).
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      const iw = w;
      check(sw <= iw, `${w}px: no sideways scroll`, `${sw}/${iw}`);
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
}

console.log(failures ? `\n${failures} check(s) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
