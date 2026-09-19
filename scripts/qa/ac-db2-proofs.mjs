#!/usr/bin/env node
/**
 * Admin-control DB-2 — every refusal and every behaviour change, through the
 * REST API, as the real actor.
 *
 *   node scripts/qa/ac-db2-proofs.mjs
 *
 * A dry run proves arithmetic, not access: it connects as a superuser with no
 * JWT, where every `has_role(auth.uid(), 'admin')` guard takes its internal
 * branch. So everything an admin, a customer or a rider is supposed to be
 * refused is proved here instead, signed in as them, over the same HTTP the
 * apps use.
 *
 * What it touches on the shared project: it moves four settings and puts each
 * one back inside the same run (orders.max_active_per_customer,
 * runner.delivery_photo_required, and — only to show the refusal —
 * dispatch.granted_boost is left alone). It never places an order, never
 * changes a plan, and never leaves an override behind: the two grant attempts
 * are refusals, so nothing is written.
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
  if (!j.access_token)
    throw new Error(`sign-in failed for ${email}: ${JSON.stringify(j).slice(0, 200)}`);
  return j.access_token;
}

const H = (token) => ({
  apikey: ANON,
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
});
const SVC = { apikey: SRV, authorization: `Bearer ${SRV}`, 'content-type': 'application/json' };

async function rpc(token, fn, args) {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: H(token),
    body: JSON.stringify(args ?? {}),
  });
  const body = await r.json().catch(() => null);
  return { status: r.status, body };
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
  const customers = Object.values(
    JSON.parse(readFileSync('.qa/customer-credentials.json', 'utf8')).customers,
  );
  const runners = JSON.parse(readFileSync('.qa/runner-credentials.json', 'utf8'));
  const allRunners = [runners, ...(runners.others ?? [])];

  const aTok = await signIn(admin.email, admin.password);
  console.log(`\nAs ${admin.email} (admin)\n`);

  // ---- P2: the secret guard and the read-only feature lists -----------------
  let res = await rpc(aTok, 'admin_update_setting', {
    _key: 'billing.vendor_feature_keys',
    _value: ['orders'],
    _note: 'qa proof',
  });
  check(
    'P2 a feature list is read-only, not a credential',
    err(res) === 'setting_read_only',
    err(res),
  );

  res = await rpc(aTok, 'admin_update_setting', {
    _key: 'payments.paystack_secret_key',
    _value: 'x',
    _note: 'qa proof',
  });
  check('P2 a secret-shaped key is still refused', err(res) === 'secret_shaped_key', err(res));

  // ---- P1: plans and features ----------------------------------------------
  const vendors = await svcGet('vendors?select=id,name&limit=1');
  const runnerRows = await svcGet('runners?select=user_id&limit=1');
  // Owner-answers G2-G4 (owner answer F55) changed the expected answer here, on
  // purpose. `priority_dispatch` and `surge_access` were the two keys nothing
  // read, so granting them was refused; both now have readers, so both may be
  // granted and the refusal is proved with a key that really has no reader.
  // The rule this checks is unchanged -- a stall cannot be granted a feature
  // nothing reads -- only the list of such features is now empty.
  res = await rpc(aTok, 'admin_set_vendor_feature', {
    _vendor_id: vendors[0].id,
    _feature: 'priority_dispatch',
    _enabled: true,
    _note: 'qa proof',
  });
  check(
    'P1 a stall can now be granted priority dispatch, because something reads it',
    res.status === 200 && (res.body?.features?.priority_dispatch ?? null) === true,
    err(res),
  );
  // Put it straight back: this script leaves nothing behind.
  await rpc(aTok, 'admin_set_vendor_feature', {
    _vendor_id: vendors[0].id,
    _feature: 'priority_dispatch',
    _enabled: null,
    _note: 'qa proof',
  });

  res = await rpc(aTok, 'admin_set_vendor_feature', {
    _vendor_id: vendors[0].id,
    _feature: 'no_such_feature',
    _enabled: true,
    _note: 'qa proof',
  });
  check(
    'P1 a stall cannot be granted a feature nothing reads',
    err(res) === 'feature_not_in_use',
    err(res),
  );

  res = await rpc(aTok, 'admin_set_runner_feature', {
    _runner_id: runnerRows[0].user_id,
    _feature: 'surge_access',
    _enabled: true,
    _note: 'qa proof',
  });
  check(
    'P1 a rider can now be granted surge access, because something reads it',
    res.status === 200 && (res.body?.features?.surge_access ?? null) === true,
    err(res),
  );
  await rpc(aTok, 'admin_set_runner_feature', {
    _runner_id: runnerRows[0].user_id,
    _feature: 'surge_access',
    _enabled: null,
    _note: 'qa proof',
  });

  res = await rpc(aTok, 'admin_set_runner_feature', {
    _runner_id: runnerRows[0].user_id,
    _feature: 'no_such_feature',
    _enabled: true,
    _note: 'qa proof',
  });
  check(
    'P1 a rider cannot be granted a feature nothing reads',
    err(res) === 'feature_not_in_use',
    err(res),
  );

  const plans = await svcGet(
    'subscription_plans?select=id,code,dispatch_boost&code=eq.runner_plus',
  );
  res = await rpc(aTok, 'admin_upsert_plan', { _payload: { id: plans[0].id, dispatch_boost: 10 } });
  check(
    'P1 a plan boost above the ceiling is refused',
    err(res) === 'dispatch_boost_out_of_range',
    err(res),
  );

  res = await rpc(aTok, 'admin_dispatch_boost_ceiling', {});
  check('P1 the ceiling the plan editor gets is 9', res.body === 9, JSON.stringify(res.body));

  res = await rpc(aTok, 'admin_billing_features', { _audience: 'vendor' });
  const vFeat = Array.isArray(res.body) ? res.body : [];
  check(
    'P1 admin_billing_features marks priority_dispatch unused and featured_listing used',
    vFeat.find((f) => f.key === 'priority_dispatch')?.in_use === false &&
      vFeat.find((f) => f.key === 'featured_listing')?.in_use === true,
    vFeat
      .filter((f) => !f.in_use)
      .map((f) => `${f.key} (on ${JSON.stringify(f.plans)})`)
      .join(', '),
  );

  // ---- P7, P8: the settings rows -------------------------------------------
  const rows = await svcGet(
    'admin_settings?select=key,value,is_public&key=in.(auth.otp_sms_template,support.response_time_text,kyc.review_turnaround_text,support.email,admin.support_email,admin.feedback_email,service.radius_km,dispatch.granted_boost,orders.stale_hours,orders.accept_warning_minutes,score.grade_thresholds,score.platinum_min_trips,score.fast_decline_seconds,orders.max_active_per_customer,orders.ready_pickup_timeout_minutes)',
  );
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  check(
    'P8 the three contact settings ship empty',
    ['support.email', 'admin.support_email', 'admin.feedback_email'].every(
      (k) => byKey[k]?.value === '',
    ),
    ['support.email', 'admin.support_email', 'admin.feedback_email']
      .map((k) => `${k}="${byKey[k]?.value}"`)
      .join(' '),
  );
  check(
    'P7 the SMS template holds today’s wording with {code}',
    typeof byKey['auth.otp_sms_template']?.value === 'string' &&
      byKey['auth.otp_sms_template'].value.includes('{code}'),
    byKey['auth.otp_sms_template']?.value,
  );

  // Anon sees the public ones and none of the private ones.
  const pub = await fetch(`${U}/rest/v1/admin_settings_public?select=key,value`, {
    headers: { apikey: ANON, authorization: `Bearer ${ANON}` },
  }).then((r) => r.json());
  const pubKeys = new Set(pub.map((r) => r.key));
  check(
    'P7/P8 an app reads the public copy settings and not the admin ones',
    pubKeys.has('support.email') &&
      pubKeys.has('support.response_time_text') &&
      pubKeys.has('kyc.review_turnaround_text') &&
      pubKeys.has('service.radius_km') &&
      !pubKeys.has('admin.support_email') &&
      !pubKeys.has('admin.feedback_email') &&
      !pubKeys.has('auth.otp_sms_template'),
    `${pub.length} public keys`,
  );

  // ---- P1: what a customer sees --------------------------------------------
  // `customer-login.mjs` rotates a demo customer's password every time another
  // worktree runs it, so take the first credential in the file that still
  // works, preferring one with an order in flight (the limit is worth more as a
  // proof when the customer is actually at it).
  const inFlight = await svcGet(
    'orders?select=customer_id&status=in.(vendor_pending,vendor_accepted,preparing,ready_for_pickup,runner_offered,runner_accepted,picked_up,en_route)',
  );
  const busy = new Set(inFlight.map((o) => o.customer_id));
  const ordered = [...customers].sort(
    (a, b) => (busy.has(b.id) ? 1 : 0) - (busy.has(a.id) ? 1 : 0),
  );
  let cust = null;
  let cTok = null;
  for (const c of ordered) {
    if (!c.email || !c.password) continue;
    try {
      cTok = await signIn(c.email, c.password);
      cust = c;
      break;
    } catch {
      /* rotated by another worktree — try the next */
    }
  }
  if (!cTok)
    throw new Error(
      'no demo customer password still works; run scripts/qa/customer-login.mjs --who N --no-verify',
    );
  console.log(`\nAs ${cust.name} (customer${busy.has(cust.id) ? ', one order in flight' : ''})\n`);

  const cat = await get(cTok, 'customer_vendors?select=id,name,is_featured&order=name');
  const featured = (cat.body ?? []).filter((v) => v.is_featured).map((v) => v.name);
  const starred = await svcGet('vendors?select=name&is_featured=is.true');
  check(
    'P1 the catalogue features more stalls than the admin has starred',
    featured.length > 0 && featured.length >= starred.length,
    `${featured.length} featured (${featured.join(', ')}); ${starred.length} starred`,
  );

  // ---- P3: the active-order limit, as the customer --------------------------
  const active = await svcGet(
    `orders?select=id,ref,status&customer_id=eq.${cust.id}&status=in.(vendor_pending,vendor_accepted,preparing,ready_for_pickup,runner_offered,runner_accepted,picked_up,en_route)`,
  );
  const limit = Math.max(1, active.length);
  let set = await rpc(aTok, 'admin_update_setting', {
    _key: 'orders.max_active_per_customer',
    _value: limit,
    _note: 'qa proof, restored in this run',
  });
  check(
    'P3 an admin sets the active-order limit',
    ['applied', 'unchanged'].includes(set.body?.status) && Number(set.body?.value) === limit,
    `${set.body?.status} ${JSON.stringify(set.body?.value)}`,
  );

  const cart = await svcGet(`menu_items?select=id,vendor_id&limit=1`);
  const payload = {
    idempotency_key: `ac-db2-proof-${Date.now()}`,
    type: 'vendor_order',
    vendor_id: cart[0].vendor_id,
    items: [{ menu_item_id: cart[0].id, qty: 1 }],
  };
  res = await rpc(cTok, 'place_order', { _payload: payload });
  check(
    `P3 a customer holding ${active.length} order(s) is refused at the limit of ${limit}`,
    err(res) === 'too_many_active_orders',
    `${err(res)} (${res.body?.details ?? ''})`,
  );

  res = await rpc(cTok, 'customer_price_cart', {
    _payload: {
      type: 'vendor_order',
      vendor_id: cart[0].vendor_id,
      items: [{ menu_item_id: cart[0].id, qty: 1 }],
    },
  });
  check(
    'P3 the checkout preview refuses before the customer pays',
    err(res) === 'too_many_active_orders',
    err(res),
  );

  // Emptying a setting: PostgREST turns a JSON null into SQL NULL, which
  // admin_update_setting refuses as `value_required` (it is how a client that
  // sent nothing is caught). An empty string is how an admin clears a value
  // over HTTP, and every reader treats anything that is not a number as "not
  // set" — this is the note Admin-Apps needs for the editor.
  const nullThroughRest = await rpc(aTok, 'admin_update_setting', {
    _key: 'orders.max_active_per_customer',
    _value: null,
    _note: 'qa proof',
  });
  check(
    'P3 a JSON null cannot clear a setting over REST (it arrives as SQL NULL)',
    err(nullThroughRest) === 'value_required',
    err(nullThroughRest),
  );

  set = await rpc(aTok, 'admin_update_setting', {
    _key: 'orders.max_active_per_customer',
    _value: '',
    _note: 'qa proof: back to no limit',
  });
  check(
    'P3 an empty value puts the limit back to none',
    set.body?.value === '',
    JSON.stringify(set.body?.value),
  );

  res = await rpc(cTok, 'customer_price_cart', {
    _payload: {
      type: 'vendor_order',
      vendor_id: cart[0].vendor_id,
      items: [{ menu_item_id: cart[0].id, qty: 1 }],
    },
  });
  // The same call again: the limit no longer refuses it. It stops at the next
  // thing the preview wants (an address), which is exactly where a cart with no
  // dropoff always stopped.
  check(
    'P3 with no limit the same customer is not refused for the limit',
    res.status === 200 ? res.body?.total_kobo > 0 : err(res) !== 'too_many_active_orders',
    res.status === 200 ? `total ${res.body?.total_kobo}` : `stops at ${err(res)} instead`,
  );

  // ---- P3, P5, P10: as riders ----------------------------------------------
  const cancelRider = await svcGet(
    'wallet_transactions?select=wallet_id&idempotency_key=like.cancel-runner:*&limit=1',
  );
  const riderId = cancelRider[0]?.wallet_id;
  const riderCreds = allRunners.find((r) => r.runner_id === riderId) ?? allRunners[5];
  const rTok = await signIn(riderCreds.email, riderCreds.password);
  console.log(`\nAs ${riderCreds.runner_name ?? riderCreds.name ?? riderCreds.email} (rider)\n`);

  res = await rpc(rTok, 'runner_earnings_summary', {});
  const all = res.body?.all_time ?? {};
  const keyed = await svcGet(
    `wallet_transactions?select=amount_kobo,idempotency_key&wallet_id=eq.${riderCreds.runner_id}&type=eq.earning&status=eq.completed`,
  );
  const sumOf = (prefix) =>
    keyed
      .filter((t) => (t.idempotency_key ?? '').startsWith(prefix))
      .reduce((a, t) => a + t.amount_kobo, 0);
  check(
    'P10 the rider’s all-time totals count the trip pay a cancellation credited',
    Number(all.cancel_trip_kobo) === sumOf('cancel-runner:') && Number(all.cancel_trip_kobo) > 0,
    `cancel_trip_kobo ${all.cancel_trip_kobo} vs ${sumOf('cancel-runner:')} in the wallet`,
  );
  check(
    'P10 the repaid errand outlay is reported and never counted as earnings',
    Number(all.reimbursed_kobo) === sumOf('cancel-errand-spend:') &&
      Number(all.payout_kobo) ===
        Number(all.fee_kobo) +
          Number(all.tips_kobo) -
          Number(all.commission_kobo) +
          Number(all.cancel_trip_kobo),
    `reimbursed ${all.reimbursed_kobo}, payout ${all.payout_kobo} = fee ${all.fee_kobo} + tips ${all.tips_kobo} - commission ${all.commission_kobo} + cancel ${all.cancel_trip_kobo}`,
  );

  const wallet = await get(
    rTok,
    'runner_wallet_summary?select=earnings_all_time_kobo,errand_reimbursed_all_time_kobo',
  );
  const w = wallet.body?.[0] ?? {};
  check(
    'P10 the rider’s wallet card keeps the repayment out of earnings',
    Number(w.errand_reimbursed_all_time_kobo) === sumOf('cancel-errand-spend:'),
    `earnings ${w.earnings_all_time_kobo}, repaid outlay ${w.errand_reimbursed_all_time_kobo}`,
  );

  res = await rpc(rTok, 'runner_score_state', {});
  check(
    'P5 the rider is told what each grade asks for',
    res.body?.thresholds?.scores?.silver === 50 &&
      res.body?.thresholds?.scores?.gold === 70 &&
      res.body?.thresholds?.scores?.platinum === 85 &&
      res.body?.thresholds?.platinum_trips === 50,
    JSON.stringify(res.body?.thresholds),
  );

  // The delivery photo, on a rider who is actually on a delivery.
  const onDelivery = await svcGet(
    'orders?select=runner_id&status=in.(runner_accepted,picked_up,en_route)&runner_id=not.is.null&limit=1',
  );
  const dRider = allRunners.find((r) => r.runner_id === onDelivery[0]?.runner_id);
  if (dRider) {
    const dTok = await signIn(dRider.email, dRider.password);
    let d = await get(dTok, 'runner_active_delivery?select=order_id,delivery_photo_required');
    check(
      'P3 a rider on a delivery is told a photo is required',
      d.body?.[0]?.delivery_photo_required === true,
      JSON.stringify(d.body?.[0]),
    );
    await rpc(aTok, 'admin_update_setting', {
      _key: 'runner.delivery_photo_required',
      _value: false,
      _note: 'qa proof, restored in this run',
    });
    d = await get(dTok, 'runner_active_delivery?select=order_id,delivery_photo_required');
    check(
      'P3 switching it off reaches the rider',
      d.body?.[0]?.delivery_photo_required === false,
      JSON.stringify(d.body?.[0]),
    );
    await rpc(aTok, 'admin_update_setting', {
      _key: 'runner.delivery_photo_required',
      _value: true,
      _note: 'qa proof: back on',
    });
    d = await get(dTok, 'runner_active_delivery?select=delivery_photo_required');
    check(
      'P3 and it is back on',
      d.body?.[0]?.delivery_photo_required === true,
      JSON.stringify(d.body?.[0]),
    );
  } else {
    check(
      'P3 a rider on a delivery is told a photo is required',
      false,
      'no rider is on a delivery right now',
    );
  }

  // ---- P9: one timezone, one market day ------------------------------------
  res = await rpc(cTok, 'market_day', {});
  check(
    'P9 market_day answers for a signed-in customer',
    typeof res.body === 'string' && res.body.length > 0,
    res.body,
  );

  const nonAdmin = await rpc(cTok, 'admin_billing_features', { _audience: 'vendor' });
  check('P1 a customer cannot read the feature list', err(nonAdmin) === 'forbidden', err(nonAdmin));

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed\n`);
  if (failed.length) {
    for (const f of failed) console.log(`FAIL ${f.name}: ${f.detail}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
