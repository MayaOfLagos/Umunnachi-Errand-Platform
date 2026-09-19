#!/usr/bin/env node
/**
 * Owner-answers build, Plans-Guards (G1–G8) — every refusal and every new read,
 * over REST, as the real actor.
 *
 *   node scripts/qa/oa-plans-proofs.mjs
 *
 * A dry run proves arithmetic, not access. The migration dry runs connect as a
 * superuser with no JWT, where `auth.uid()` is null and every internal branch is
 * taken; so what a customer, a stall owner, a rider and an admin are actually
 * allowed to do is proved here instead, signed in as them, over the same HTTP
 * the apps use.
 *
 * What it touches on the shared project: it grants `priority_dispatch` to one
 * stall and `surge_access` to one rider and immediately clears both overrides,
 * and it moves `pricing.publish_commission` and puts it back inside the same
 * run. It never places an order, never moves money and never runs the expiry
 * job.
 *
 * Exit codes: 0 every check passed · 1 one or more failed.
 */
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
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

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail ? ` — ${detail}` : ''}`);
};

async function signIn(email, password) {
  const r = await fetch(`${U}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json();
  return j.access_token ?? null;
}

const H = (token) => ({
  apikey: ANON,
  ...(token ? { authorization: `Bearer ${token}` } : {}),
  'content-type': 'application/json',
});
const SVC = { apikey: SRV, authorization: `Bearer ${SRV}`, 'content-type': 'application/json' };

async function rpc(token, fn, args) {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: H(token),
    body: JSON.stringify(args ?? {}),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function get(token, path) {
  const r = await fetch(`${U}/rest/v1/${path}`, { headers: H(token) });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function svcGet(path) {
  const r = await fetch(`${U}/rest/v1/${path}`, { headers: SVC });
  return r.json();
}
const err = (res) => res.body?.message ?? res.body?.error ?? `HTTP ${res.status}`;

async function main() {
  const admin = JSON.parse(readFileSync('.qa/credentials.json', 'utf8'));
  const vendor = JSON.parse(readFileSync('.qa/vendor-credentials.json', 'utf8'));
  const runner = JSON.parse(readFileSync('.qa/runner-credentials.json', 'utf8'));
  const customers = Object.values(
    JSON.parse(readFileSync('.qa/customer-credentials.json', 'utf8')).customers,
  );

  const aTok = await signIn(admin.email, admin.password);
  const vTok = await signIn(vendor.email, vendor.password);
  const rTok = await signIn(runner.email, runner.password);
  let cTok = null;
  for (const c of customers) {
    cTok = await signIn(c.email, c.password);
    if (cTok) break;
  }
  if (!aTok || !vTok || !rTok || !cTok) {
    console.error('could not sign everybody in — .qa credentials are stale');
    process.exit(1);
  }

  // ---- G1 ------------------------------------------------------------------
  console.log('\nG1 — an unpaid order expires\n');

  let res = await rpc(cTok, 'orders_expire_unpaid', {});
  check(
    'G1 a signed-in customer cannot run the expiry job',
    res.status === 404 || /permission denied|Could not find the function/i.test(err(res)),
    err(res),
  );

  res = await get(
    null,
    'admin_settings_public?select=key,value&key=eq.orders.unpaid_expiry_minutes',
  );
  check(
    'G1 the expiry window is public, so checkout can say it in words',
    res.status === 200 && res.body?.[0]?.value === 30,
    JSON.stringify(res.body),
  );

  res = await rpc(cTok, 'orders__payment_in_flight', { _order_id: null, _window_minutes: 30 });
  check(
    'G1 the in-flight test is not callable by a signed-in user',
    res.status === 404 || /permission denied|Could not find the function/i.test(err(res)),
    err(res),
  );

  // ---- G2 ------------------------------------------------------------------
  console.log('\nG2 — priority dispatch\n');

  res = await rpc(vTok, 'vendor_dispatch_priority', {});
  check(
    'G2 a stall reads what priority dispatch bought it',
    res.status === 200 && res.body?.vendor_id === vendor.vendor_id,
    JSON.stringify(res.body),
  );
  const shipped = res.body?.head_start_seconds;
  check('G2 the head start ships at 0, so nothing is held back', shipped === 0, String(shipped));

  res = await rpc(cTok, 'vendor_dispatch_priority', {});
  check(
    'G2 a customer with no stall is refused, not given somebody else’s',
    res.status !== 200 && /no_vendor|forbidden/.test(err(res)),
    err(res),
  );

  res = await rpc(cTok, 'vendor_dispatch_priority', { _vendor_id: vendor.vendor_id });
  check(
    'G2 a customer cannot name a stall and read its dispatch standing',
    res.status !== 200 && /forbidden/.test(err(res)),
    err(res),
  );

  const anOrder = await svcGet('orders?select=id&limit=1');
  res = await rpc(vTok, 'dispatch__order_head_start_seconds', { _order_id: anOrder[0].id });
  check(
    'G2 the head start itself is service-role only',
    res.status === 404 || /permission denied|Could not find the function/i.test(err(res)),
    err(res),
  );

  // ---- G3 ------------------------------------------------------------------
  console.log('\nG3 — surge access\n');

  res = await rpc(rTok, 'runner_surge_access', {});
  check(
    'G3 a rider reads what surge access bought them',
    res.status === 200 && res.body?.runner_id === runner.runner_id,
    JSON.stringify(res.body),
  );
  check(
    'G3 the head start ships at 0 and no surge is configured',
    res.body?.head_start_seconds === 0 && res.body?.surge_configured === false,
    `head_start=${res.body?.head_start_seconds} surge_configured=${res.body?.surge_configured}`,
  );

  res = await rpc(cTok, 'runner_surge_access', { _runner_id: runner.runner_id });
  check(
    'G3 a customer cannot read a rider’s standing',
    res.status !== 200 && /forbidden|no_runner/.test(err(res)),
    err(res),
  );

  res = await rpc(cTok, 'find_dispatch_candidates', {
    _order_id: anOrder[0].id,
    _radius_meters: 8000,
    _location_freshness_seconds: 600,
    _exclude_runners: [],
    _limit: 5,
  });
  check(
    'G3 dispatch is still closed to a signed-in user after the surge gate went in',
    res.status === 404 || /permission denied|Could not find the function/i.test(err(res)),
    err(res),
  );

  // ---- G4 ------------------------------------------------------------------
  console.log('\nG4 — the plan editor\n');

  const aVendor = await svcGet('vendors?select=id&limit=1');
  const aRunner = await svcGet('runners?select=user_id&limit=1');

  res = await rpc(aTok, 'admin_set_vendor_feature', {
    _vendor_id: aVendor[0].id,
    _feature: 'priority_dispatch',
    _enabled: true,
    _note: 'oa proof',
  });
  check(
    'G4 an admin may now tick priority dispatch on a stall',
    res.status === 200 && res.body?.features?.priority_dispatch === true,
    err(res),
  );
  await rpc(aTok, 'admin_set_vendor_feature', {
    _vendor_id: aVendor[0].id,
    _feature: 'priority_dispatch',
    _enabled: null,
    _note: 'oa proof',
  });

  res = await rpc(aTok, 'admin_set_runner_feature', {
    _runner_id: aRunner[0].user_id,
    _feature: 'surge_access',
    _enabled: true,
    _note: 'oa proof',
  });
  check(
    'G4 an admin may now tick surge access on a rider',
    res.status === 200 && res.body?.features?.surge_access === true,
    err(res),
  );
  await rpc(aTok, 'admin_set_runner_feature', {
    _runner_id: aRunner[0].user_id,
    _feature: 'surge_access',
    _enabled: null,
    _note: 'oa proof',
  });

  const vf = await rpc(aTok, 'admin_billing_features', { _audience: 'vendor' });
  const rf = await rpc(aTok, 'admin_billing_features', { _audience: 'runner' });
  const unread = [...(vf.body ?? []), ...(rf.body ?? [])].filter(
    (f) => f.in_use === false && (f.plans ?? []).length > 0,
  );
  check(
    'G4 the /plans alert has nothing left to draw',
    unread.length === 0,
    unread.map((f) => f.key).join(', ') || '(none)',
  );

  // ---- G5 ------------------------------------------------------------------
  console.log('\nG5 — commission on a boost\n');

  res = await rpc(vTok, 'settle__runner_commission', {
    _order_id: anOrder[0].id,
    _runner_id: aRunner[0].user_id,
    _runner_fee_kobo: 100000,
  });
  check(
    'G5 the commission seam is not reachable by a signed-in stall',
    res.status === 404 || /permission denied|Could not find the function/i.test(err(res)),
    err(res),
  );

  // ---- G8 ------------------------------------------------------------------
  console.log('\nG8 — what a stall is told it pays\n');

  res = await get(cTok, 'vendors?select=id,name,commission_pct&limit=3');
  check(
    'G8 a signed-in customer can no longer read a negotiated rate',
    res.status === 403 || /permission denied/i.test(err(res)),
    `HTTP ${res.status} ${err(res)}`,
  );

  res = await get(cTok, 'vendors?select=id,name&limit=3');
  check(
    'G8 and can still browse the stalls',
    res.status === 200 && Array.isArray(res.body) && res.body.length > 0,
    `HTTP ${res.status}, ${Array.isArray(res.body) ? res.body.length : '?'} rows`,
  );

  res = await get(vTok, 'vendors?select=id,name,commission_pct&limit=3');
  check(
    'G8 not even a stall owner reads the column directly — they read their own rate through vendor_terms',
    res.status === 403 || /permission denied/i.test(err(res)),
    `HTTP ${res.status} ${err(res)}`,
  );

  res = await rpc(null, 'vendor_terms', {});
  check(
    'G8 anonymous: the ₦0 activation fee is stated, the commission is not',
    res.status === 200 &&
      res.body?.activation_fee_kobo === 0 &&
      res.body?.commission_visible === false &&
      res.body?.standard_commission_pct === null,
    JSON.stringify(res.body),
  );

  res = await rpc(cTok, 'vendor_terms', {});
  check(
    'G8 an applicant is told the standard rate and nothing about anybody’s stall',
    res.status === 200 &&
      res.body?.commission_visible === true &&
      res.body?.standard_commission_pct !== null &&
      res.body?.vendor_id === null &&
      res.body?.your_commission_pct === null,
    JSON.stringify(res.body),
  );

  res = await rpc(vTok, 'vendor_terms', {});
  check(
    'G8 the stall is told its own effective rate',
    res.status === 200 &&
      res.body?.vendor_id === vendor.vendor_id &&
      res.body?.your_commission_pct !== null,
    JSON.stringify(res.body),
  );

  res = await rpc(cTok, 'vendor__commission_pct_for', { _vendor_id: vendor.vendor_id });
  check(
    'G8 a customer asking directly for a stall’s negotiated rate gets null',
    res.status === 200 && res.body === null,
    JSON.stringify(res.body),
  );

  // The policy really is a policy.
  await rpc(aTok, 'admin_update_setting', {
    _key: 'pricing.publish_commission',
    _value: 'hidden',
    _note: 'oa proof',
  });
  res = await rpc(cTok, 'vendor_terms', {});
  check(
    'G8 set to hidden, an applicant is told nothing about the rate',
    res.body?.commission_visible === false && res.body?.standard_commission_pct === null,
    JSON.stringify(res.body),
  );
  const back = await rpc(aTok, 'admin_update_setting', {
    _key: 'pricing.publish_commission',
    _value: 'applicants',
    _note: 'oa proof',
  });
  check(
    'G8 and the setting is put back',
    back.body?.value === 'applicants',
    JSON.stringify(back.body),
  );

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) {
    console.log('FAILED:');
    for (const f of failed) console.log(`  · ${f.name} — ${f.detail}`);
  }
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
