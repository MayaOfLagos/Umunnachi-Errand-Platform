// Standing assertions for runner plans and entitlements (20260911000004).
//
//   node scripts/qa/runner-plans.mjs        # or: pnpm plans:verify
//
// Contract §4 requires that `runner_billing_resolve` and Chidi's
// `runner_commission_resolve` report the same `fee_pct` and `cap_kobo` for every
// runner. They cannot disagree by construction -- the first reads the rate out of
// the second rather than computing a second ladder -- but "cannot disagree by
// construction" is an argument and this is evidence, and it is the assertion that
// catches it if either function is ever rewritten by somebody who does not know
// that.
//
// Six checks, in the order they would matter if they broke:
//
//   1. The two resolvers agree, per runner, on rate, cap and source.
//   2. ADR-004 -- the dispatch boost cannot out-rank a grade, let alone a band.
//      A Platinum rider on the free plan must beat a Bronze rider on Pro.
//   3. The basics are never gated: every runner's entitlements contain trips,
//      wallet, payouts, ratings and notifications, whatever their plan is doing.
//   4. A lapsed subscription charges the platform default, never the plan's rate,
//      and carries no dispatch boost.
//   5. Audience integrity: no plan is bound to the wrong kind of party.
//   6. Payments name exactly one party.
//
// Exit code is non-zero on the first failed check, so this is safe in CI.
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const env = Object.fromEntries(
  readFileSync(resolve(root, '.env.local'), 'utf8')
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
const H = {
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  'content-type': 'application/json',
};

const get = async (path) => {
  const r = await fetch(`${U}/rest/v1/${path}`, { headers: H });
  const j = await r.json();
  if (!Array.isArray(j))
    throw new Error(`${path.split('?')[0]}: ${JSON.stringify(j).slice(0, 300)}`);
  return j;
};
const rpc = async (fn, body) => {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify(body ?? {}),
  });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.json();
};

const naira = (kobo) => (kobo == null ? '—' : `₦${(kobo / 100).toLocaleString('en-NG')}`);
const pad = (v, n) => String(v ?? '').padEnd(n);
const num = (v) => (v == null ? null : Number(v));

let failures = 0;
const fail = (msg) => {
  failures += 1;
  console.log(`  ✗ ${msg}`);
};
const pass = (msg) => console.log(`  ✓ ${msg}`);

// --- the riders ------------------------------------------------------------
const runners = await get('runners?select=user_id&order=user_id');
if (runners.length === 0) throw new Error('no runners — run pnpm db:seed:demo first');

const rows = [];
for (const { user_id } of runners) {
  const [billing] = await rpc('runner_billing_resolve', { _runner_id: user_id });
  const [commission] = await rpc('runner_commission_resolve', { _runner_id: user_id });
  const boost = await rpc('dispatch__plan_boost', { _runner_id: user_id });
  const features = await rpc('runner_entitlements', { _runner_id: user_id });
  rows.push({ id: user_id, billing, commission, boost, features });
}

console.log(`\nRunner plans — ${rows.length} riders\n`);
console.log(
  `  ${pad('rider', 10)}${pad('plan', 13)}${pad('status', 10)}${pad('rate', 8)}${pad('cap', 9)}${pad('src', 9)}${pad('boost', 6)}features`,
);
for (const r of rows) {
  const b = r.billing ?? {};
  console.log(
    `  ${pad(r.id.slice(0, 8), 10)}${pad(b.plan_code ?? '—', 13)}${pad(b.status ?? '—', 10)}` +
      `${pad(b.fee_pct != null ? `${Number(b.fee_pct)}%` : '—', 8)}${pad(naira(b.cap_kobo), 9)}` +
      `${pad(b.fee_source ?? '—', 9)}${pad(r.boost, 6)}${(r.features ?? []).join(' ')}`,
  );
}

// --- 1. the two resolvers agree -------------------------------------------
console.log('\n1. runner_billing_resolve and runner_commission_resolve agree (contract §4)');
{
  let bad = 0;
  for (const r of rows) {
    const b = r.billing ?? {};
    const c = r.commission ?? {};
    if (num(b.fee_pct) !== num(c.rate_pct)) {
      fail(`${r.id.slice(0, 8)}: fee_pct ${b.fee_pct} vs rate_pct ${c.rate_pct}`);
      bad += 1;
    } else if (num(b.cap_kobo) !== num(c.cap_kobo)) {
      fail(`${r.id.slice(0, 8)}: cap_kobo ${b.cap_kobo} vs ${c.cap_kobo}`);
      bad += 1;
    } else if (b.fee_source !== c.source) {
      fail(`${r.id.slice(0, 8)}: fee_source ${b.fee_source} vs source ${c.source}`);
      bad += 1;
    }
  }
  if (bad === 0) pass(`${rows.length} riders, identical rate, cap and source`);
}

// --- 2. ADR-004 ------------------------------------------------------------
console.log('\n2. ADR-004 — money buys rate and speed, performance buys reach');
{
  const plans = await get(
    'subscription_plans?select=code,audience,dispatch_boost,price_kobo&audience=eq.runner',
  );
  const over = plans.filter((p) => p.dispatch_boost > 2 || p.dispatch_boost < 0);
  if (over.length > 0)
    fail(
      `plans outside the 0..2 boost range: ${over.map((p) => `${p.code}=${p.dispatch_boost}`).join(', ')}`,
    );
  else
    pass(
      `every runner plan's dispatch_boost is 0..2 (${plans.map((p) => `${p.code}=${p.dispatch_boost}`).join(', ')})`,
    );

  const runtimeOver = rows.filter((r) => r.boost > 2 || r.boost < 0);
  if (runtimeOver.length > 0)
    fail(`dispatch__plan_boost returned out of range for ${runtimeOver.length} riders`);
  else pass('dispatch__plan_boost is clamped to 0..2 for every rider');

  // The ranking, straight out of contract §5: (band * 1000) - grade_pts - boost,
  // lower is better. A Platinum rider paying nothing against a Bronze rider on
  // the most expensive plan there is, both in the same band.
  const gradePts = { bronze: 0, silver: 10, gold: 20, platinum: 30 };
  const maxBoost = Math.max(0, ...plans.map((p) => p.dispatch_boost ?? 0));
  const platinumFree = 1 * 1000 - gradePts.platinum - 0;
  const bronzePaid = 1 * 1000 - gradePts.bronze - maxBoost;
  if (platinumFree < bronzePaid) {
    pass(
      `a Platinum rider on the free plan (rank ${platinumFree}) out-ranks a Bronze rider on the best plan (rank ${bronzePaid})`,
    );
  } else {
    fail(`ADR-004 IS BROKEN: Platinum free ranks ${platinumFree}, Bronze paid ranks ${bronzePaid}`);
  }
  const smallestGradeGap = 10;
  if (maxBoost >= smallestGradeGap)
    fail(`the boost (${maxBoost}) can cross a grade gap (${smallestGradeGap})`);
  else
    pass(
      `the biggest boost (${maxBoost}) is smaller than the gap between two grades (${smallestGradeGap})`,
    );
}

// --- 3. never gate the basics ---------------------------------------------
console.log('\n3. the basics are never gated');
{
  const floor = ['trips', 'wallet', 'payouts', 'ratings', 'notifications'];
  let bad = 0;
  for (const r of rows) {
    const missing = floor.filter((f) => !(r.features ?? []).includes(f));
    if (missing.length > 0) {
      fail(`${r.id.slice(0, 8)} (${r.billing?.status ?? '—'}) is missing ${missing.join(', ')}`);
      bad += 1;
    }
  }
  if (bad === 0)
    pass(
      `all ${rows.length} riders keep ${floor.join(', ')} — including every lapsed and cancelled one`,
    );
}

// --- 4. a lapse falls back to the default ---------------------------------
console.log('\n4. a lapsed subscription charges the platform default, not the plan');
{
  const settings = Object.fromEntries(
    (
      await get(
        'admin_settings?select=key,value&key=in.(pricing.runner_commission_pct,pricing.runner_commission_max_kobo)',
      )
    ).map((x) => [x.key, x.value]),
  );
  const defPct = Number(settings['pricing.runner_commission_pct'] ?? 10);
  const defCap = Number(settings['pricing.runner_commission_max_kobo'] ?? 20000);
  const lapsed = rows.filter((r) => r.billing?.lapsed === true);
  if (lapsed.length === 0) {
    console.log(
      '  · no lapsed rider in the data — seed one with pnpm db:seed:demo to exercise this',
    );
  }
  for (const r of lapsed) {
    const b = r.billing;
    if (b.fee_source === 'plan')
      fail(`${r.id.slice(0, 8)} is lapsed and still charged by the plan`);
    else if (
      b.fee_source === 'default' &&
      (num(b.fee_pct) !== defPct || num(b.cap_kobo) !== defCap)
    ) {
      fail(
        `${r.id.slice(0, 8)} is lapsed but resolves ${b.fee_pct}% / ${naira(b.cap_kobo)} rather than ${defPct}% / ${naira(defCap)}`,
      );
    } else if (r.boost !== 0) {
      fail(`${r.id.slice(0, 8)} is lapsed and still has a dispatch boost of ${r.boost}`);
    } else {
      pass(
        `${r.id.slice(0, 8)} lapsed off ${b.plan_code}: ${b.fee_pct}% capped ${naira(b.cap_kobo)}, source ${b.fee_source}, boost 0`,
      );
    }
  }
}

// --- 5. audience integrity -------------------------------------------------
console.log('\n5. no plan is bound to the wrong kind of party');
{
  const runnerPlanIds = new Set(
    (await get('subscription_plans?select=id&audience=eq.runner')).map((p) => p.id),
  );
  const vendorPlanIds = new Set(
    (await get('subscription_plans?select=id&audience=eq.vendor')).map((p) => p.id),
  );

  const rSubs = await get('runner_subscriptions?select=id,runner_id,plan_id');
  const strayRunner = rSubs.filter((x) => !runnerPlanIds.has(x.plan_id));
  if (strayRunner.length > 0)
    fail(`${strayRunner.length} runner subscriptions point at a non-runner plan`);
  else pass(`${rSubs.length} runner subscriptions, all on runner plans`);

  const vSubs = await get('vendor_subscriptions?select=id,vendor_id,plan_id');
  const strayVendor = vSubs.filter((x) => !vendorPlanIds.has(x.plan_id));
  if (strayVendor.length > 0)
    fail(`${strayVendor.length} vendor subscriptions point at a non-vendor plan`);
  else pass(`${vSubs.length} vendor subscriptions, all on vendor plans`);

  const rOv = await get('runner_billing_overrides?select=runner_id,plan_id');
  const strayROv = rOv.filter((x) => x.plan_id && !runnerPlanIds.has(x.plan_id));
  if (strayROv.length > 0)
    fail(`${strayROv.length} runner billing overrides force a non-runner plan`);
  else pass(`${rOv.length} runner billing overrides, none forcing the wrong audience`);
}

// --- 6. a payment names exactly one party ---------------------------------
console.log('\n6. every subscription payment names exactly one party');
{
  const pays = await get('subscription_payments?select=id,vendor_id,runner_id,provider_ref');
  const bad = pays.filter((x) => Boolean(x.vendor_id) === Boolean(x.runner_id));
  if (bad.length > 0)
    fail(
      `${bad.length} payments name both parties or neither: ${bad
        .slice(0, 3)
        .map((x) => x.provider_ref)
        .join(', ')}`,
    );
  else pass(`${pays.length} payments, each with exactly one of vendor_id / runner_id`);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} check${failures === 1 ? '' : 's'} failed.`);
  process.exit(1);
}
console.log('All runner-plan assertions passed.');
