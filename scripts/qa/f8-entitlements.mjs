#!/usr/bin/env node
/**
 * Fix-first build, Apps, F8 — no permissive entitlements in production.
 *
 *   node scripts/qa/f8-entitlements.mjs            # both parts
 *   node scripts/qa/f8-entitlements.mjs --app-only # part A only, no network
 *
 * PART A — the vendor app's fallback, from the real source.
 *   `apps/vendor-pwa/src/lib/entitlements.ts` is transpiled with the repo's own
 *   TypeScript and imported, and `resolveEntitlements` is driven with a fake reader:
 *   - a PGRST202 twice in production -> `lockedEntitlements`: `orders` true, every
 *     other feature false with reason `unavailable`; one retry after >= 300 ms; one
 *     error-level log naming the vendor id and the code
 *   - the same in development -> the permissive set, a warning, no error log
 *   - a null jsonb payload twice in production -> locked (it used to be permissive
 *     with no error at all)
 *   - a PGRST205 then a real payload -> the real payload (the retry recovers)
 *   - any other error (42501) -> thrown, no retry, no fallback
 *   - `lockCopy('unavailable', ...)` draws no action and names no reason it cannot know
 *
 * PART B — the plan's QA assertion, through PostgREST with the owner's own JWT, for a
 * stall whose KYC is `not_started` (Nkwo Farm Produce on 2026-09-16):
 *   - `vendor_entitlements` -> `features.menu === false`, `features.payouts === false`
 *   - `vendor_respond_to_order('accept')` -> HTTP 400 `feature_locked`, hint `orders`,
 *     and nothing written (order status and `order_events` unchanged)
 *   That stall has no orders at all, so the probe inserts one fixture order at
 *   `vendor_pending` through the service role (`placed_at = now()`, so the
 *   minute-by-minute auto-decline, which takes only orders older than its timeout,
 *   leaves it alone) and deletes it in a `finally`. The only trace is one consumed
 *   order ref number.
 *
 * Exit code: 0 every check passed; 1 any check failed or the harness broke.
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const appOnly = process.argv.includes('--app-only');

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

// ---------------------------------------------------------------------------
// PART A
// ---------------------------------------------------------------------------
async function partA() {
  console.log(
    '\nF8 · part A · resolveEntitlements, transpiled from apps/vendor-pwa/src/lib/entitlements.ts',
  );
  const require = createRequire(join(root, 'package.json'));
  const ts = require('typescript');
  const source = readFileSync(join(root, 'apps/vendor-pwa/src/lib/entitlements.ts'), 'utf8');
  const out = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  if (/^\s*import\s/m.test(out.outputText)) {
    throw new Error('entitlements.ts has a runtime import; it must stay a pure module');
  }
  const dir = mkdtempSync(join(tmpdir(), 'f8-'));
  const file = join(dir, 'entitlements.mjs');
  writeFileSync(file, out.outputText);
  const E = await import(pathToFileURL(file).href);

  const VENDOR = '0c795965-6b66-4e41-bde3-c628c13af9e4';
  const isUnresolved = (e) =>
    ['42P01', '42883', 'PGRST202', 'PGRST205'].includes(e.code ?? '') ||
    /does not exist|Could not find the (function|table)/i.test(e.message);
  const others = E.FEATURE_KEYS.filter((k) => k !== 'orders');

  function harness(results) {
    const calls = [];
    const logs = { error: [], warn: [] };
    const sleeps = [];
    let i = 0;
    return {
      calls,
      logs,
      sleeps,
      read: async () => {
        calls.push(Date.now());
        const r = results[Math.min(i++, results.length - 1)];
        if (r instanceof Error || (r && r.__throw)) throw r.__throw ?? r;
        return r;
      },
      log: { error: (m) => logs.error.push(m), warn: (m) => logs.warn.push(m) },
      sleep: async (ms) => {
        sleeps.push(ms);
        await new Promise((res) => setTimeout(res, ms));
      },
    };
  }
  const pgrst = (code) => ({
    __throw: { message: `Could not find the function public.vendor_entitlements`, code },
  });

  // 1. PGRST202 twice, production
  {
    const h = harness([pgrst('PGRST202'), pgrst('PGRST202')]);
    const t0 = Date.now();
    const ent = await E.resolveEntitlements(VENDOR, h.read, {
      production: true,
      isUnresolved,
      sleep: h.sleep,
      log: h.log,
    });
    const gap = h.calls.length === 2 ? h.calls[1] - h.calls[0] : -1;
    console.log('   production, PGRST202 twice');
    check(ent.features.orders === true, 'features.orders === true (the F7 carve-out)');
    check(
      others.every((k) => ent.features[k] === false),
      'every other feature false',
      others.filter((k) => ent.features[k] !== false).join(',') || '',
    );
    check(ent.features.menu === false && ent.features.payouts === false, 'menu and payouts false');
    check(
      others.every((k) => ent.reasons[k] === 'unavailable') && ent.reasons.orders === undefined,
      "reason 'unavailable' on every locked feature",
    );
    check(h.calls.length === 2, 'read twice (one retry)', `calls=${h.calls.length}`);
    check(
      h.sleeps.length === 1 && h.sleeps[0] === 300 && gap >= 295,
      'retry after ~300 ms',
      `slept=${h.sleeps} gap=${gap}ms total=${Date.now() - t0}ms`,
    );
    check(
      h.logs.error.length === 1 &&
        h.logs.error[0].includes(VENDOR) &&
        h.logs.error[0].includes('PGRST202'),
      'one error-level log with the vendor id and the code',
      JSON.stringify(h.logs.error[0] ?? ''),
    );
    check(h.logs.warn.length === 0, 'no warning in production');
  }

  // 2. same, development
  {
    const h = harness([pgrst('PGRST202')]);
    const ent = await E.resolveEntitlements(VENDOR, h.read, {
      production: false,
      isUnresolved,
      sleep: h.sleep,
      log: h.log,
    });
    console.log('   development, PGRST202 twice');
    check(
      E.FEATURE_KEYS.every((k) => ent.features[k] === true),
      'permissive (development only)',
    );
    check(h.calls.length === 2, 'still retried once', `calls=${h.calls.length}`);
    check(h.logs.error.length === 0 && h.logs.warn.length === 1, 'a warning, not an error');
  }

  // 3. null jsonb, production
  {
    const h = harness([null, null]);
    const ent = await E.resolveEntitlements(VENDOR, h.read, {
      production: true,
      isUnresolved,
      sleep: h.sleep,
      log: h.log,
    });
    console.log('   production, null payload twice');
    check(
      ent.features.menu === false && ent.features.payouts === false && ent.features.orders === true,
      'locked except orders (was permissive)',
    );
    check(
      h.logs.error.length === 1 && h.logs.error[0].includes('null_payload'),
      'error log names null_payload',
      JSON.stringify(h.logs.error[0] ?? ''),
    );
    check(
      E.parseEntitlements(null, VENDOR) === null,
      'parseEntitlements(null) returns null, not the permissive set',
    );
    check(E.parseEntitlements([], VENDOR) === null, 'parseEntitlements([]) returns null');
  }

  // 4. PGRST205 then a real payload
  {
    const real = {
      vendor_id: VENDOR,
      onboarding_complete: false,
      mode: 'platform_pct',
      plan: null,
      status: 'none',
      period_end: null,
      lapsed: false,
      fee_pct: 10,
      features: { orders: false, menu: false, payouts: false },
      reasons: { orders: 'onboarding', menu: 'onboarding', payouts: 'onboarding' },
    };
    const h = harness([pgrst('PGRST205'), real]);
    const ent = await E.resolveEntitlements(VENDOR, h.read, {
      production: true,
      isUnresolved,
      sleep: h.sleep,
      log: h.log,
    });
    console.log('   production, PGRST205 then the real payload');
    check(h.calls.length === 2 && h.logs.error.length === 0, 'the retry recovered, nothing logged');
    check(
      ent.features.orders === false && ent.reasons.orders === 'onboarding',
      "the database's answer wins (orders locked, reason onboarding)",
    );
  }

  // 5. another error
  {
    const h = harness([{ __throw: { message: 'permission denied', code: '42501' } }]);
    let thrown = null;
    try {
      await E.resolveEntitlements(VENDOR, h.read, {
        production: true,
        isUnresolved,
        sleep: h.sleep,
        log: h.log,
      });
    } catch (e) {
      thrown = e;
    }
    console.log('   production, 42501');
    check(
      thrown?.code === '42501' && h.calls.length === 1,
      'thrown as before, no retry, no fallback',
    );
  }

  // 6. the copy
  {
    const copy = E.lockCopy('unavailable', 'menu', {
      whatsapp: 'https://wa.me/1',
      tel: 'tel:+1',
      phoneLabel: '+1',
    });
    console.log("   lockCopy('unavailable', 'menu')");
    check(copy.action === null, 'no action', JSON.stringify(copy.title));
    check(
      !/plan|onboarding/i.test(copy.title + copy.description),
      'names no plan or onboarding reason',
    );
  }
}

// ---------------------------------------------------------------------------
// PART B
// ---------------------------------------------------------------------------
async function partB() {
  console.log(
    '\nF8 · part B · the plan assertion through PostgREST, as the owner of a KYC not_started stall',
  );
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
    if (!Array.isArray(j))
      throw new Error(`${p.split('?')[0]}: ${JSON.stringify(j).slice(0, 200)}`);
    return j;
  };

  const credsFile = JSON.parse(readFileSync(join(root, '.qa/vendor-credentials.json'), 'utf8'));
  const all = [credsFile, ...(credsFile.others ?? [])];
  const kyc = await get('vendor_kyc?select=vendor_id,status');
  const target = all.find(
    (c) => kyc.find((k) => k.vendor_id === c.vendor_id)?.status === 'not_started',
  );
  if (!target) throw new Error('no stall with KYC not_started has a QA login');
  const [vendor] = await get(`vendors?select=id,name,status,is_verified&id=eq.${target.vendor_id}`);
  console.log(
    `   ${vendor.name} (KYC not_started, stall ${vendor.status}, is_verified ${vendor.is_verified})`,
  );

  const tokRes = await fetch(`${U}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email: target.email, password: target.password }),
  });
  const tok = await tokRes.json();
  if (!tok.access_token) throw new Error(`sign-in failed for ${target.email}`);
  const rpcAs = async (fn, args) => {
    const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: ANON,
        authorization: `Bearer ${tok.access_token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(args ?? {}),
    });
    const text = await r.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    return { status: r.status, body };
  };

  const ent = await rpcAs('vendor_entitlements', {});
  check(ent.status === 200, 'vendor_entitlements as the owner', `HTTP ${ent.status}`);
  check(
    ent.body?.features?.menu === false,
    'features.menu === false',
    `reason ${ent.body?.reasons?.menu}`,
  );
  check(
    ent.body?.features?.payouts === false,
    'features.payouts === false',
    `reason ${ent.body?.reasons?.payouts}`,
  );
  console.log(
    `         onboarding_complete=${ent.body?.onboarding_complete} orders=${ent.body?.features?.orders} (${ent.body?.reasons?.orders})`,
  );

  // Fixture: one order at vendor_pending for this stall, deleted in finally.
  const [template] = await get(
    'orders?select=customer_id,pickup_location,dropoff_location,delivery_village_id&type=eq.vendor_order&order=placed_at.desc&limit=1',
  );
  const ins = await fetch(`${U}/rest/v1/orders`, {
    method: 'POST',
    headers: { ...svc, prefer: 'return=representation' },
    body: JSON.stringify({
      type: 'vendor_order',
      status: 'vendor_pending',
      customer_id: template.customer_id,
      vendor_id: vendor.id,
      pickup_location: template.pickup_location,
      dropoff_location: template.dropoff_location,
      delivery_village_id: template.delivery_village_id,
      dropoff_address_line1: 'QA fixture for fix-first F8, deleted by the script',
      subtotal_kobo: 100000,
      delivery_fee_kobo: 60000,
      service_fee_kobo: 2500,
      tip_kobo: 0,
      total_kobo: 162500,
      payment_method: 'wallet',
      placed_at: new Date().toISOString(),
    }),
  });
  const insBody = await ins.json();
  if (!ins.ok || !insBody?.[0]?.id)
    throw new Error(`fixture insert: ${JSON.stringify(insBody).slice(0, 300)}`);
  const order = insBody[0];
  console.log(`   fixture order ${order.ref} (${order.id}) at vendor_pending`);
  try {
    const eventsBefore = (await get(`order_events?select=id&order_id=eq.${order.id}`)).length;
    const res = await rpcAs('vendor_respond_to_order', { _order_id: order.id, _action: 'accept' });
    check(
      res.status === 400 && res.body?.message === 'feature_locked' && res.body?.hint === 'orders',
      "vendor_respond_to_order('accept') refused",
      `HTTP ${res.status} ${res.body?.message} details=${res.body?.details} hint=${res.body?.hint}`,
    );
    const [after] = await get(`orders?select=status,accepted_at&id=eq.${order.id}`);
    const eventsAfter = (await get(`order_events?select=id&order_id=eq.${order.id}`)).length;
    check(
      after.status === 'vendor_pending' &&
        after.accepted_at === null &&
        eventsBefore === eventsAfter,
      'nothing written',
      `status ${after.status}, order_events ${eventsBefore}->${eventsAfter}`,
    );
  } finally {
    await fetch(`${U}/rest/v1/order_events?order_id=eq.${order.id}`, {
      method: 'DELETE',
      headers: svc,
    });
    const del = await fetch(`${U}/rest/v1/orders?id=eq.${order.id}`, {
      method: 'DELETE',
      headers: { ...svc, prefer: 'return=representation' },
    });
    const gone = (await get(`orders?select=id&id=eq.${order.id}`)).length === 0;
    console.log(`   fixture ${order.ref} deleted: HTTP ${del.status}, gone=${gone}`);
    if (!gone) failures++;
  }
}

try {
  await partA();
  if (!appOnly) await partB();
} catch (e) {
  console.error(`\nHARNESS FAILURE: ${e.message}`);
  process.exit(1);
}
console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
