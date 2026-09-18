#!/usr/bin/env node
/**
 * Cancel-split build, D4: the brief's table proved as the people it is for.
 *
 *   node scripts/qa/cancel-split.mjs                 # every case
 *   node scripts/qa/cancel-split.mjs row1 row3 admin # any subset (see CASES below)
 *   QA_RIDER_INDEX=5 node scripts/qa/cancel-split.mjs   # 5 (Chisom Mbah) is the default
 *
 * Every order is placed with `place_order` as a real customer, walked by the
 * stall owner and the rider through their own RPCs with their own JWTs, and
 * cancelled by `customer_cancel_order` as that customer or `admin_cancel_order`
 * as the QA admin, all through PostgREST. The service role only reads state
 * back, creates the QA customer's login, puts the rider online at the stall and
 * writes the rider's offer (what `dispatch-order` would do), and calls
 * `order_settlement_check` to read the balance.
 *
 * WHO PLAYS
 *   customer  split-db@customer.errand.demo, created on the first run and reused.
 *             Nobody else's customer, so `orders.max_active_per_customer` never
 *             trips over another agent's orders. Funded by the admin through
 *             `admin_adjust_wallet`.
 *   stall     .qa/vendor-credentials.json (Chef Obinna's Grill)
 *   rider     .qa/runner-credentials.json at QA_RIDER_INDEX (default 5)
 *   admin     .qa/credentials.json
 *
 * For each case: the preview the customer (or admin) sees, the cancel, every
 * money row the order carries afterwards, the three wallets' movement, the
 * settlement check, and a second cancel that must be refused and change nothing.
 * The expected amounts are the brief's table computed here from the order's own
 * S, D, F, runner fee and tip -- independently of the database -- so a wrong
 * split cannot agree with itself.
 *
 * Exit 0 when every check passes, 1 otherwise. Leaves real cancelled orders
 * behind (and one delivered errand); settled money cannot be unwound.
 */
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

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
if (!U || !ANON || !SRV) {
  console.error('.env.local is missing NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY / SERVICE_ROLE_KEY');
  process.exit(1);
}
const svc = { apikey: SRV, authorization: `Bearer ${SRV}`, 'content-type': 'application/json' };

const get = async (p) => {
  const r = await fetch(`${U}/rest/v1/${p}`, { headers: svc });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(`${p.split('?')[0]}: ${JSON.stringify(j).slice(0, 200)}`);
  return j;
};
const post = async (t, body) => {
  const r = await fetch(`${U}/rest/v1/${t}`, {
    method: 'POST',
    headers: { ...svc, prefer: 'return=minimal' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`POST ${t}: ${(await r.text()).slice(0, 200)}`);
};
const patch = async (t, q, body) => {
  const r = await fetch(`${U}/rest/v1/${t}?${q}`, {
    method: 'PATCH',
    headers: { ...svc, prefer: 'return=minimal' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`PATCH ${t}: ${(await r.text()).slice(0, 200)}`);
};
const svcRpc = (fn, args) =>
  fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: svc,
    body: JSON.stringify(args),
  }).then((r) => r.json());

async function signIn(email, password) {
  const r = await fetch(`${U}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json();
  if (!j.access_token)
    throw new Error(`sign-in failed for ${email}: ${JSON.stringify(j).slice(0, 160)}`);
  return j.access_token;
}

async function call(token, fn, args) {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: ANON,
      authorization: `Bearer ${token ?? ANON}`,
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
  return { ok: r.ok, status: r.status, body };
}
async function rpcAs(token, fn, args) {
  const r = await call(token, fn, args);
  if (!r.ok) throw new Error(`${fn} -> ${r.status} ${JSON.stringify(r.body).slice(0, 260)}`);
  return r.body;
}

const naira = (k) => '₦' + (Number(k) / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  —  ' + detail : ''}`);
  if (!ok) failures++;
};
const section = (s) => console.log(`\n== ${s}`);

async function refuses(token, fn, args, code, label) {
  const r = await call(token, fn, args);
  const msg = typeof r.body === 'object' && r.body ? (r.body.message ?? '') : String(r.body);
  const hint = typeof r.body === 'object' && r.body ? (r.body.hint ?? '') : '';
  check(
    !r.ok && msg === code,
    label,
    r.ok ? 'it succeeded' : `HTTP ${r.status} ${msg}${hint ? ' — "' + hint + '"' : ''}`,
  );
  return r;
}

/** Every money row an order has, and a signature that changes if anything is added. */
async function moneyOf(orderId) {
  const [w, l, e, n] = await Promise.all([
    get(
      `wallet_transactions?select=id,wallet_id,type,direction,amount_kobo,idempotency_key,note&related_order_id=eq.${orderId}&order=created_at,id`,
    ),
    get(
      `platform_ledger?select=id,source,signed_kobo,idempotency_key&related_order_id=eq.${orderId}&order=created_at`,
    ),
    get(`order_events?select=id,type&order_id=eq.${orderId}`),
    get(`notification_log?select=id&related_order_id=eq.${orderId}`),
  ]);
  return {
    wallet: w,
    ledger: l,
    events: e.length,
    notes: n.length,
    sig: JSON.stringify([w.map((x) => x.id), l.map((x) => x.id), e.length, n.length]),
  };
}
const byKey = (m, prefix, orderId) =>
  m.wallet
    .filter((x) => x.idempotency_key === `${prefix}:${orderId}`)
    .reduce((s, x) => s + (x.direction === '+' ? 1 : -1) * Number(x.amount_kobo), 0);
const printRows = (m, who) =>
  console.log(
    '   rows:\n' +
      m.wallet
        .map(
          (x) =>
            `     wallet_tx        ${(x.type + x.direction).padEnd(10)} ${String(x.amount_kobo).padStart(9)}  ${who[x.wallet_id] ?? x.wallet_id.slice(0, 8)}  ${x.idempotency_key}`,
        )
        .join('\n') +
      (m.ledger.length ? '\n' : '') +
      m.ledger
        .map(
          (l) =>
            `     platform_ledger  ${l.source.padEnd(10)} ${String(l.signed_kobo).padStart(9)}  Errand    ${l.idempotency_key}`,
        )
        .join('\n'),
  );

const balance = async (uid) =>
  Number((await get(`wallets?select=balance_kobo&user_id=eq.${uid}`))[0]?.balance_kobo ?? 0);

/** How a wallet moved since `since`: its balance change, and the rows that made it. */
async function walletMove(uid, before, since) {
  const after = await balance(uid);
  const rows = await get(
    `wallet_transactions?select=related_order_id,direction,amount_kobo,idempotency_key&wallet_id=eq.${uid}&created_at=gte.${since}&status=eq.completed`,
  );
  return { delta: after - before, rows };
}

// ---------------------------------------------------------------------------

const CASES = [
  'row1',
  'row2',
  'row3',
  'admin',
  'admin100',
  'problem',
  'unpaid',
  'errand',
  'errand-rider',
  'errand-bought',
  'access',
];
const want = new Set(process.argv.slice(2));
const run = (k) => want.size === 0 || want.has(k);

(async () => {
  const adminCreds = JSON.parse(readFileSync('.qa/credentials.json', 'utf8'));
  const vend = JSON.parse(readFileSync('.qa/vendor-credentials.json', 'utf8'));
  const runners = JSON.parse(readFileSync('.qa/runner-credentials.json', 'utf8'));
  const riderIndex = Number(process.env.QA_RIDER_INDEX || 5);
  const rider = [runners, ...(runners.others ?? [])][riderIndex];
  if (!Number.isInteger(riderIndex) || !rider)
    throw new Error(`QA_RIDER_INDEX=${process.env.QA_RIDER_INDEX}: no rider login at that index`);

  const adminTok = await signIn(adminCreds.email, adminCreds.password);
  const vendTok = await signIn(vend.email, vend.password);
  const rideTok = await signIn(rider.email, rider.password);

  // The QA customer: created once, reused. Its password is reset each run.
  const email = 'split-db@customer.errand.demo';
  const PW = 'split-db-' + Date.now();
  const list = await fetch(`${U}/auth/v1/admin/users?page=1&per_page=500`, { headers: svc }).then(
    (r) => r.json(),
  );
  let user = (list.users ?? []).find((u) => u.email === email);
  if (!user) {
    const r = await fetch(`${U}/auth/v1/admin/users`, {
      method: 'POST',
      headers: svc,
      body: JSON.stringify({
        email,
        password: PW,
        email_confirm: true,
        user_metadata: { display_name: 'Ngozi Splitcheck', demo: true, split_check: true },
      }),
    });
    if (!r.ok) throw new Error(`create ${email}: ${(await r.text()).slice(0, 200)}`);
    user = await r.json();
  } else {
    const r = await fetch(`${U}/auth/v1/admin/users/${user.id}`, {
      method: 'PUT',
      headers: svc,
      body: JSON.stringify({ password: PW, email_confirm: true }),
    });
    if (!r.ok) throw new Error(`reset ${email}: ${(await r.text()).slice(0, 200)}`);
  }
  if (!(await get(`user_roles?select=role&user_id=eq.${user.id}&role=eq.customer`)).length)
    await post('user_roles', { user_id: user.id, role: 'customer' });
  const custId = user.id;
  const custTok = await signIn(email, PW);

  const [vendor] = await get(`vendors?select=id,name,owner_id,status&owner_id=eq.${vend.owner_id}`);
  if (!vendor || vendor.status !== 'open') throw new Error(`${vend.vendor_name} is not open`);
  const items = await get(
    `menu_items?select=id,name,price_kobo&vendor_id=eq.${vendor.id}&is_available=eq.true&order=price_kobo.desc&limit=2`,
  );
  const [policyRow] = await get('admin_settings?select=value&key=eq.cancellation.refund_pct');
  const policy = policyRow.value;
  // Admin-control K4 (20260918000012): every stage reads its own row; there is
  // no mapping any more, and a stage missing from the table refunds the food in
  // full (it used to read 0).
  const gFor = (stage) =>
    typeof policy[stage] === 'number' ? Math.max(0, Math.min(100, Math.round(policy[stage]))) : 100;

  const who = {
    [custId]: 'customer',
    [vendor.owner_id]: 'stall   ',
    [rider.runner_id]: 'rider   ',
  };
  console.log(
    `customer ${email} · stall ${vendor.name} · rider ${rider.runner_name ?? rider.email} (index ${riderIndex}) · admin ${adminCreds.email}`,
  );
  console.log(`policy cancellation.refund_pct = ${JSON.stringify(policy)}`);

  // Leftovers from a run that died halfway would trip orders.max_active_per_customer.
  const stale = await get(
    `orders?select=id,ref,status&customer_id=eq.${custId}&status=in.(created,vendor_pending,vendor_accepted,preparing,ready_for_pickup,runner_offered,runner_accepted)`,
  );
  for (const o of stale)
    await call(custTok, 'customer_cancel_order', { _order_id: o.id, _reason: 'other' });
  if (stale.length) console.log(`cleared ${stale.length} live order(s) left by an earlier run`);

  const fund = async () => {
    const have = await balance(custId);
    if (have < 6000000)
      await rpcAs(adminTok, 'admin_adjust_wallet', {
        _user_id: custId,
        _amount_kobo: 8000000 - have,
        _reason: 'QA: cancel-split float',
      });
  };

  const place = async (tip = 0, method = 'wallet') => {
    await fund();
    return rpcAs(custTok, 'place_order', {
      _payload: {
        type: 'vendor_order',
        vendor_id: vendor.id,
        items: items.map((i) => ({ menu_item_id: i.id, qty: 1 })),
        dropoff: { line1: 'Behind the school', label: 'Home', lng: 6.9089, lat: 6.1823 },
        payment_method: method,
        tip_kobo: tip,
        idempotency_key: randomUUID(),
      },
    });
  };
  const placeErrand = async (tip = 0) => {
    await fund();
    return rpcAs(custTok, 'place_order', {
      _payload: {
        type: 'custom_errand',
        errand: {
          description:
            'QA split: buy a crate of bottled water at the market and bring it to the gate.',
          budget_kobo: 400000,
        },
        dropoff: { line1: 'Behind the school', label: 'Home', lng: 6.9089, lat: 6.1823 },
        payment_method: 'wallet',
        tip_kobo: tip,
        idempotency_key: randomUUID(),
      },
    });
  };

  const stallTo = async (orderId, to) => {
    const [o] = await get(`orders?select=status&id=eq.${orderId}`);
    if (o.status === 'vendor_pending')
      await rpcAs(vendTok, 'vendor_respond_to_order', { _order_id: orderId, _action: 'accept' });
    if (to === 'preparing' || to === 'ready_for_pickup')
      await rpcAs(vendTok, 'vendor_advance_order', { _order_id: orderId, _to: 'preparing' });
    if (to === 'ready_for_pickup')
      await rpcAs(vendTok, 'vendor_advance_order', { _order_id: orderId, _to: 'ready_for_pickup' });
  };

  /** Rider online where the order is collected, offered it, accepts it through their own RPC. */
  const riderAccepts = async (orderId) => {
    const [o] = await get(`orders?select=pickup_location&id=eq.${orderId}`);
    const now = new Date().toISOString();
    await post('runner_locations', {
      user_id: rider.runner_id,
      location: o.pickup_location ?? 'SRID=4326;POINT(6.9089 6.1823)',
      heading: 0,
      speed: 0,
      accuracy: 8,
      recorded_at: now,
    });
    await patch('runner_status', `user_id=eq.${rider.runner_id}`, {
      status: 'online',
      last_seen_at: now,
      online_since: now,
    });
    await post('runner_offers', {
      order_id: orderId,
      runner_id: rider.runner_id,
      status: 'pending',
      expires_at: new Date(Date.now() + 120000).toISOString(),
      distance_meters: 500,
      attempt_number: 1,
      radius_km: 3,
    });
    const [offer] = await get(
      `runner_offers?select=id&order_id=eq.${orderId}&runner_id=eq.${rider.runner_id}&status=eq.pending`,
    );
    await rpcAs(rideTok, 'runner_respond_to_offer', { _offer_id: offer.id, _action: 'accept' });
  };

  /**
   * One cancel, measured completely. `expect(o)` returns the table's amounts for
   * this order, computed here from its S, D, F, runner fee and tip.
   */
  async function proveCancel({ label, orderId, as, pct, expect, reason }) {
    const [o] = await get(
      `orders?select=id,ref,type,status,subtotal_kobo,delivery_fee_kobo,service_fee_kobo,tip_kobo,runner_fee_kobo,total_kobo,runner_id&id=eq.${orderId}`,
    );
    const want = expect(o);
    const preview =
      as === 'admin'
        ? await rpcAs(adminTok, 'admin_cancel_preview', {
            _order_id: orderId,
            _refund_pct: pct ?? null,
          })
        : await rpcAs(custTok, 'customer_cancel_preview', { _order_id: orderId });

    const since = new Date(Date.now() - 1000).toISOString();
    const b0 = {
      cust: await balance(custId),
      stall: await balance(vendor.owner_id),
      rider: await balance(rider.runner_id),
    };
    const m0 = await moneyOf(orderId);

    const result =
      as === 'admin'
        ? await rpcAs(adminTok, 'admin_cancel_order', {
            _order_id: orderId,
            _reason: reason ?? `QA cancel-split: ${label}`,
            ...(pct == null ? {} : { _refund_pct: pct }),
          })
        : await rpcAs(custTok, 'customer_cancel_order', {
            _order_id: orderId,
            _reason: reason ?? 'changed_mind',
          });

    const m1 = await moneyOf(orderId);
    const refunds = m1.wallet
      .filter((x) => x.type === 'refund' && x.wallet_id === custId)
      .reduce((s, x) => s + Number(x.amount_kobo), 0);
    const refundedNow =
      refunds -
      m0.wallet
        .filter((x) => x.type === 'refund' && x.wallet_id === custId)
        .reduce((s, x) => s + Number(x.amount_kobo), 0);
    const stall = byKey(m1, 'cancel-vendor', orderId);
    const trip = byKey(m1, 'cancel-runner', orderId);
    const kept = m1.ledger
      .filter((l) => l.source === 'cancellation_retained')
      .reduce((s, l) => s + Number(l.signed_kobo), 0);
    const otherLedger = m1.ledger.filter((l) => l.source !== 'cancellation_retained');
    const settle = await svcRpc('order_settlement_check', { _order_id: orderId });

    console.log(
      `   ${o.ref} ${o.type} at ${o.status}: S ${o.subtotal_kobo} D ${o.delivery_fee_kobo} F ${o.service_fee_kobo} runner fee ${o.runner_fee_kobo} tip ${o.tip_kobo}, paid ${settle?.paid_kobo}`,
    );
    const got = { refund: refundedNow, vendor: stall, runner: trip, platform: kept };
    check(
      got.refund === want.refund &&
        got.vendor === want.vendor &&
        got.runner === want.runner &&
        got.platform === want.platform,
      `${label}: customer ${naira(want.refund)}, stall ${naira(want.vendor)}, rider ${naira(want.runner)}, Errand ${naira(want.platform)} — as the table says`,
      `rows: refund ${got.refund}, cancel-vendor ${got.vendor}, cancel-runner ${got.runner}, cancellation_retained ${got.platform}`,
    );
    check(
      Number(preview.refund_kobo) === want.refund &&
        Number(preview.vendor_kobo) === want.vendor &&
        Number(preview.runner_kobo) === want.runner &&
        Number(preview.platform_kobo) === want.platform &&
        preview.allowed === true,
      `the ${as === 'admin' ? 'admin' : 'customer'} saw exactly this before confirming`,
      `preview rule ${preview.rule}, refund ${naira(preview.refund_kobo)} (${preview.refund_pct}% of the food)`,
    );
    if (as !== 'admin')
      check(
        Number(result.refund_kobo) === want.refund &&
          Number(result.vendor_kobo) === want.vendor &&
          Number(result.runner_kobo) === want.runner &&
          Number(result.platform_kobo) === want.platform,
        'and customer_cancel_order answered the same amounts',
        `refund_pct ${result.refund_pct}, rule ${result.rule}`,
      );
    check(
      otherLedger.length === 0,
      'no commission or other ledger row: only Errand’s own share, if any',
      otherLedger.map((l) => `${l.source} ${l.signed_kobo}`).join(', ') || 'none',
    );

    // The three wallets moved by exactly these rows (and anything else that
    // happened on them meanwhile is listed, not hidden).
    for (const [name, uid, share] of [
      ['customer', custId, want.refund],
      ['stall', vendor.owner_id, want.vendor],
      ['rider', rider.runner_id, want.runner],
    ]) {
      const mv = await walletMove(uid, b0[name === 'customer' ? 'cust' : name], since);
      const mine = mv.rows
        .filter((x) => x.related_order_id === orderId)
        .reduce((s, x) => s + (x.direction === '+' ? 1 : -1) * Number(x.amount_kobo), 0);
      const all = mv.rows.reduce(
        (s, x) => s + (x.direction === '+' ? 1 : -1) * Number(x.amount_kobo),
        0,
      );
      check(
        mine === share && mv.delta === all,
        `the ${name}’s wallet moved ${naira(share)} for this order`,
        `balance ${mv.delta >= 0 ? '+' : ''}${mv.delta}${all !== mine ? ` (incl. ${all - mine} from other orders meanwhile)` : ''}`,
      );
    }
    check(
      settle?.balanced === true && settle?.basis === 'paid' && Number(settle?.drift_kobo) === 0,
      'order_settlement_check balances it: paid = refunded + kept + stall + rider',
      `paid ${settle?.paid_kobo} = refunded ${settle?.refunded_kobo} + kept ${settle?.platform_take_kobo} + stall ${settle?.cancel_vendor_kobo} + rider ${settle?.cancel_runner_kobo}, drift ${settle?.drift_kobo}`,
    );
    printRows(m1, who);

    // Twice.
    const again =
      as === 'admin'
        ? await call(adminTok, 'admin_cancel_order', {
            _order_id: orderId,
            _reason: reason ?? `QA cancel-split: ${label}`,
            ...(pct == null ? {} : { _refund_pct: pct }),
          })
        : await call(custTok, 'customer_cancel_order', {
            _order_id: orderId,
            _reason: reason ?? 'changed_mind',
          });
    const m2 = await moneyOf(orderId);
    check(
      !again.ok && again.body?.message === 'order_not_cancellable' && m2.sig === m1.sig,
      'cancelling it a second time is refused and changes nothing',
      `HTTP ${again.status} ${again.body?.message ?? ''}; ${m1.wallet.length} wallet / ${m1.ledger.length} ledger rows, ${m1.events} events, ${m1.notes} notifications, still`,
    );
    return { o, m: m1, result, preview };
  }

  // The table, computed here.
  const food = (o, g) => Math.round((Number(o.subtotal_kobo) * g) / 100);
  const R = (o) => Math.min(Number(o.runner_fee_kobo), Number(o.delivery_fee_kobo));

  // ===========================================================================
  if (run('row1')) {
    section('Row 1 — cancelled at vendor_pending: everything paid comes back, nobody is paid');
    const p = await place(0);
    await proveCancel({
      label: 'row 1 (vendor_pending)',
      orderId: p.order_id,
      as: 'customer',
      expect: (o) => ({ refund: Number(o.total_kobo), vendor: 0, runner: 0, platform: 0 }),
    });
  }

  if (run('row2')) {
    section(
      'Row 2 — cancelled at preparing (the stall has started, no rider): D + F + S × g% + tip back, the stall paid S − S × g%',
    );
    const p = await place(5000);
    await stallTo(p.order_id, 'preparing');
    const r = await proveCancel({
      label: 'row 2 (preparing)',
      orderId: p.order_id,
      as: 'customer',
      expect: (o) => {
        const g = gFor('preparing');
        return {
          refund:
            Number(o.delivery_fee_kobo) +
            Number(o.service_fee_kobo) +
            food(o, g) +
            Number(o.tip_kobo),
          vendor: Number(o.subtotal_kobo) - food(o, g),
          runner: 0,
          platform: 0,
        };
      },
    });
    const [told] = await get(
      `notification_log?select=payload&related_order_id=eq.${p.order_id}&user_id=eq.${vendor.owner_id}&template_key=eq.order_cancelled&channel=eq.in_app`,
    );
    check(
      String(told?.payload?.body ?? '').includes(
        `${naira(r.result.vendor_kobo)} for the food you prepared`,
      ),
      'the stall is told what it received for the food',
      `"${told?.payload?.body ?? 'nothing'}"`,
    );

    // 20260917000012. Errand kept nothing on this cancel; an admin's goodwill
    // afterwards is Errand's own money and must be booked as its expense.
    if (run('goodwill') || want.size === 0 || want.has('row2')) {
      for (const pass of [1, 2]) {
        const g = await call(adminTok, 'admin_issue_refund', {
          _order_id: p.order_id,
          _amount_kobo: 1000,
          _reason: 'QA cancel-split: goodwill after a split cancel',
        });
        const m = await moneyOf(p.order_id);
        const goodwill = m.wallet.filter(
          (x) => x.type === 'refund' && Number(x.amount_kobo) === 1000,
        );
        const expense = m.ledger.filter((l) => l.source === 'refund');
        const settle = await svcRpc('order_settlement_check', { _order_id: p.order_id });
        check(
          g.ok &&
            goodwill.length === 1 &&
            expense.length === 1 &&
            Number(expense[0].signed_kobo) === -1000 &&
            settle?.balanced === true,
          `pass ${pass}: the admin's ₦10.00 goodwill after it is one wallet row and one −1,000 expense row, and the order balances`,
          `HTTP ${g.status}; ledger [${m.ledger.map((l) => `${l.source} ${l.signed_kobo}`).join(', ')}], drift ${settle?.drift_kobo}`,
        );
      }
    }
  }

  if (run('row3')) {
    section(
      'Row 3 — cancelled at runner_accepted: S × g% + tip back, the stall S − S × g%, the rider R, Errand F + (D − R)',
    );
    const p = await place(5000);
    await stallTo(p.order_id, 'ready_for_pickup');
    await riderAccepts(p.order_id);
    const r = await proveCancel({
      label: 'row 3 (runner_accepted)',
      orderId: p.order_id,
      as: 'customer',
      reason: 'too_slow',
      expect: (o) => {
        const g = gFor('runner_accepted');
        return {
          refund: food(o, g) + Number(o.tip_kobo),
          vendor: Number(o.subtotal_kobo) - food(o, g),
          runner: R(o),
          platform: Number(o.service_fee_kobo) + Number(o.delivery_fee_kobo) - R(o),
        };
      },
    });
    const [told] = await get(
      `notification_log?select=payload&related_order_id=eq.${p.order_id}&user_id=eq.${rider.runner_id}&template_key=eq.order_cancelled&channel=eq.in_app`,
    );
    check(
      String(told?.payload?.body ?? '').includes(`${naira(r.result.runner_kobo)} for the trip`),
      'the rider is told what they were paid for the trip',
      `"${told?.payload?.body ?? 'nothing'}"`,
    );
    const [rs] = await get(`runner_status?select=status&user_id=eq.${rider.runner_id}`);
    check(rs.status === 'online', 'and the rider is free again', `status=${rs.status}`);
  }

  if (run('admin')) {
    section('admin_cancel_order at runner_accepted, no override — the same table, as the admin');
    const p = await place(0);
    await stallTo(p.order_id, 'ready_for_pickup');
    await riderAccepts(p.order_id);
    await proveCancel({
      label: 'admin, no override (runner_accepted)',
      orderId: p.order_id,
      as: 'admin',
      pct: null,
      expect: (o) => {
        const g = gFor('runner_accepted');
        return {
          refund: food(o, g) + Number(o.tip_kobo),
          vendor: Number(o.subtotal_kobo) - food(o, g),
          runner: R(o),
          platform: Number(o.service_fee_kobo) + Number(o.delivery_fee_kobo) - R(o),
        };
      },
    });
    const told = await get(
      `notification_log?select=user_id,payload&related_order_id=eq.${p.order_id}&template_key=eq.order_cancelled&channel=eq.in_app`,
    );
    const c = told.find((t) => t.user_id === custId);
    check(
      Boolean(c) &&
        told.some((t) => t.user_id === vendor.owner_id) &&
        told.some((t) => t.user_id === rider.runner_id),
      'the customer, the stall and the rider are each told (an admin cancel used to tell nobody)',
      `"${c?.payload?.body ?? '-'}"`,
    );
  }

  if (run('admin100')) {
    section(
      'admin_cancel_order at runner_accepted with _refund_pct 100 — a full refund, nobody paid',
    );
    const p = await place(0);
    await stallTo(p.order_id, 'ready_for_pickup');
    await riderAccepts(p.order_id);
    await proveCancel({
      label: 'admin, _refund_pct 100',
      orderId: p.order_id,
      as: 'admin',
      pct: 100,
      expect: (o) => ({ refund: Number(o.total_kobo), vendor: 0, runner: 0, platform: 0 }),
    });
  }

  if (run('problem')) {
    section(
      'A rider who reported a problem gets nothing; the trip share goes back to the customer',
    );
    const p = await place(0);
    await stallTo(p.order_id, 'ready_for_pickup');
    await riderAccepts(p.order_id);
    await rpcAs(rideTok, 'runner_report_problem', {
      _order_id: p.order_id,
      _note: 'QA cancel-split: the gate is locked and nobody answers',
    });
    const pv = await rpcAs(custTok, 'customer_cancel_preview', { _order_id: p.order_id });
    check(
      pv.allowed === false && pv.refusal === 'order_not_cancellable' && pv.stage === 'disputed',
      'the customer’s preview says it is under review and cannot be cancelled',
      `${pv.refusal}: "${pv.hint}"`,
    );
    await refuses(
      custTok,
      'customer_cancel_order',
      { _order_id: p.order_id, _reason: 'too_slow' },
      'order_not_cancellable',
      'and the customer cannot cancel it',
    );
    await proveCancel({
      label: 'admin cancels the disputed order (rider reported a problem)',
      orderId: p.order_id,
      as: 'admin',
      pct: null,
      expect: (o) => {
        const g = gFor('runner_accepted');
        return {
          refund: food(o, g) + R(o) + Number(o.tip_kobo),
          vendor: Number(o.subtotal_kobo) - food(o, g),
          runner: 0,
          platform: Number(o.service_fee_kobo) + Number(o.delivery_fee_kobo) - R(o),
        };
      },
    });
  }

  if (run('unpaid')) {
    section('Nothing paid through Errand: the order cancels and no money moves');
    const p = await place(0, 'card');
    const pv = await rpcAs(custTok, 'customer_cancel_preview', { _order_id: p.order_id });
    const c = await rpcAs(custTok, 'customer_cancel_order', {
      _order_id: p.order_id,
      _reason: 'ordered_by_mistake',
    });
    const m = await moneyOf(p.order_id);
    const settle = await svcRpc('order_settlement_check', { _order_id: p.order_id });
    check(
      pv.rule === 'nothing_paid' &&
        Number(pv.refund_kobo) === 0 &&
        c.rule === 'nothing_paid' &&
        m.wallet.length === 0 &&
        m.ledger.length === 0 &&
        settle?.balanced === true,
      `an unpaid card order (${p.ref}) cancels with no money rows`,
      `${c.status}, ${m.wallet.length} wallet / ${m.ledger.length} ledger rows, balanced ${settle?.balanced} at ${settle?.paid_kobo}`,
    );
    const again = await call(custTok, 'customer_cancel_order', {
      _order_id: p.order_id,
      _reason: 'other',
    });
    const m2 = await moneyOf(p.order_id);
    check(!again.ok && m2.sig === m.sig, 'twice: refused, nothing changed', `HTTP ${again.status}`);

    // Cash is switched off on the live project (runner.cash_enabled, a two-admin
    // setting), so no cash order can be placed to cancel. The cancel of a cash
    // order is proved in the rolled-back dry run (split-cancel.test.sql step 16).
    const cash = await call(custTok, 'place_order', {
      _payload: {
        type: 'vendor_order',
        vendor_id: vendor.id,
        items: items.map((i) => ({ menu_item_id: i.id, qty: 1 })),
        dropoff: { line1: 'Behind the school', label: 'Home', lng: 6.9089, lat: 6.1823 },
        payment_method: 'cash',
        idempotency_key: randomUUID(),
      },
    });
    check(
      !cash.ok && /cash/.test(JSON.stringify(cash.body)),
      'a cash order cannot be placed live (cash is off), so its cancel is proved in the dry run',
      `HTTP ${cash.status} ${cash.body?.message ?? ''}`,
    );
  }

  if (run('errand')) {
    section('A custom errand, no rider yet: everything comes back, goods budget included');
    const p = await placeErrand(0);
    await proveCancel({
      label: 'errand at ready_for_pickup',
      orderId: p.order_id,
      as: 'customer',
      expect: (o) => ({ refund: Number(o.total_kobo), vendor: 0, runner: 0, platform: 0 }),
    });
  }

  if (run('errand-rider')) {
    section(
      'A custom errand a rider accepted, nothing bought: the budget and tip back, the rider R, Errand F + (D − R)',
    );
    const p = await placeErrand(3000);
    await riderAccepts(p.order_id);
    await proveCancel({
      label: 'errand at runner_accepted',
      orderId: p.order_id,
      as: 'customer',
      expect: (o) => ({
        refund: Number(o.subtotal_kobo) + Number(o.tip_kobo),
        vendor: 0,
        runner: R(o),
        platform: Number(o.service_fee_kobo) + Number(o.delivery_fee_kobo) - R(o),
      }),
    });
  }

  if (run('errand-bought')) {
    section('A custom errand whose rider has already bought the goods cannot be cancelled');
    const p = await placeErrand(0);
    await riderAccepts(p.order_id);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64',
    );
    const up = async (name) => {
      const path = `${rider.runner_id}/${name}-${Date.now()}.png`;
      await fetch(`${U}/storage/v1/object/runner-media/${path}`, {
        method: 'POST',
        headers: {
          apikey: SRV,
          authorization: `Bearer ${SRV}`,
          'content-type': 'image/png',
          'x-upsert': 'true',
        },
        body: png,
      });
      return path;
    };
    await rpcAs(rideTok, 'runner_record_errand_spend', {
      _order_id: p.order_id,
      _spent_kobo: 250000,
      _receipt_path: await up('split-receipt'),
    });
    const m0 = await moneyOf(p.order_id);
    const pv = await rpcAs(custTok, 'customer_cancel_preview', { _order_id: p.order_id });
    check(
      pv.allowed === false &&
        pv.refusal === 'errand_already_bought' &&
        /support/i.test(pv.hint ?? ''),
      'the customer’s preview says so, and points to support',
      `"${pv.hint}"`,
    );
    const cr = await refuses(
      custTok,
      'customer_cancel_order',
      { _order_id: p.order_id, _reason: 'changed_mind' },
      'errand_already_bought',
      'customer_cancel_order refuses: errand_already_bought',
    );
    check(
      /support/i.test(cr.body?.hint ?? ''),
      'its hint points to support',
      `"${cr.body?.hint ?? ''}"`,
    );
    await refuses(
      adminTok,
      'admin_cancel_order',
      { _order_id: p.order_id, _reason: 'QA cancel-split: errand already bought' },
      'errand_already_bought',
      'and so does admin_cancel_order',
    );
    const m1 = await moneyOf(p.order_id);
    const [st] = await get(`orders?select=status,pickup_code&id=eq.${p.order_id}`);
    check(
      m1.sig === m0.sig && st.status === 'runner_accepted',
      'nothing moved and the errand is still the rider’s',
      `status ${st.status}, ${m1.wallet.length} wallet rows`,
    );

    // Finish it the way it has to finish: the rider collects and delivers, and
    // is repaid the ₦2,500 at settlement.
    await rpcAs(rideTok, 'runner_confirm_pickup', { _order_id: p.order_id, _code: st.pickup_code });
    await rpcAs(rideTok, 'runner_confirm_delivery', {
      _order_id: p.order_id,
      _photo_path: await up('split-delivered'),
    });
    const settle = await svcRpc('order_settlement_check', { _order_id: p.order_id });
    check(
      settle?.balanced === true && Number(settle?.errand_reimbursed_kobo) === 250000,
      'delivered instead: the rider is repaid what they spent and the order balances',
      `reimbursed ${naira(settle?.errand_reimbursed_kobo ?? 0)}, change ${naira(settle?.errand_change_kobo ?? 0)}, drift ${settle?.drift_kobo}`,
    );
  }

  if (run('access')) {
    section('Who may read a preview, and who may not');
    const p = await place(0);
    const others = JSON.parse(readFileSync('.qa/customer-credentials.json', 'utf8'));
    const otherMap = others.customers ?? others;
    let strangerTok = null;
    for (const c of Object.values(otherMap)) {
      try {
        strangerTok = await signIn(c.email, c.password);
        break;
      } catch {
        /* next */
      }
    }
    if (strangerTok) {
      await refuses(
        strangerTok,
        'customer_cancel_preview',
        { _order_id: p.order_id },
        'not_your_order',
        'another customer cannot preview this order',
      );
      await refuses(
        strangerTok,
        'customer_cancel_order',
        { _order_id: p.order_id, _reason: 'changed_mind' },
        'not_your_order',
        'nor cancel it',
      );
    } else
      check(
        false,
        'another customer could sign in',
        'none of .qa/customer-credentials.json worked',
      );
    const anon = await call(null, 'customer_cancel_preview', { _order_id: p.order_id });
    check(!anon.ok, 'anon cannot preview', `HTTP ${anon.status}`);
    for (const fn of ['order__cancel_split', 'order__cancel_refusal', 'order__cancel_pay_shares']) {
      const args =
        fn === 'order__cancel_split'
          ? { _order_id: p.order_id, _stage: 'vendor_pending' }
          : fn === 'order__cancel_refusal'
            ? { _order_id: p.order_id, _actor: 'customer' }
            : { _order_id: p.order_id, _split: { order_id: p.order_id, vendor_kobo: 100 } };
      const asCust = await call(custTok, fn, args);
      const asStall = await call(vendTok, fn, args);
      check(
        !asCust.ok && !asStall.ok,
        `${fn} is out of reach of the customer and the stall`,
        `HTTP ${asCust.status} / ${asStall.status}`,
      );
    }
    await refuses(
      custTok,
      'admin_cancel_preview',
      { _order_id: p.order_id },
      'forbidden',
      'admin_cancel_preview refuses a customer',
    );
    const mine = await rpcAs(custTok, 'customer_cancel_preview', { _order_id: p.order_id });
    check(
      mine.allowed === true && mine.stage === 'vendor_pending' && mine.rule === 'not_started',
      'its own customer reads it',
      `refund ${naira(mine.refund_kobo)} of paid ${naira(mine.paid_kobo)}`,
    );
    await rpcAs(custTok, 'customer_cancel_order', { _order_id: p.order_id, _reason: 'other' });
  }

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error('\nHALTED:', e.message);
  process.exit(1);
});
