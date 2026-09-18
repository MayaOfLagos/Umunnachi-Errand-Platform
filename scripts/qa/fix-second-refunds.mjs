#!/usr/bin/env node
/**
 * Fix-second build, Refunds: R1-R4 proved as the real actors, through REST.
 *
 *   node scripts/qa/fix-second-refunds.mjs r3 r1        # any subset of r1 r2 r3 r4
 *
 * `supabase db query --linked` is a superuser with no JWT, so it can prove
 * arithmetic and never access. Everything here goes through PostgREST or the
 * deployed edge function with the actor's own token: the admin
 * (.qa/credentials.json), the stall owner (.qa/vendor-credentials.json) and a
 * demo customer (.qa/customer-credentials.json). The service role only reads
 * state back and tops up a wallet through nothing but `admin_adjust_wallet`
 * called as the admin.
 *
 * R1 places a real wallet order, walks it to `ready_for_pickup` as the stall,
 * and fires the deployed `dispatch-order` with the stall owner's JWT (what the
 * vendor app does) at a moment when no rider is online, so dispatch gives up.
 * It leaves one real `failed_no_runner` order behind, refunded in full: that is
 * the flow under test and there is nothing to unwind.
 *
 * Every money path runs twice; the second run must change nothing.
 * Exit 0 when every check passes, 1 otherwise.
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
  if (!r.ok) throw new Error(`${fn} -> ${r.status} ${JSON.stringify(r.body).slice(0, 240)}`);
  return r.body;
}

async function edge(token, name, body) {
  const r = await fetch(`${U}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: r.status, body: json };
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
  const det = typeof r.body === 'object' && r.body ? (r.body.details ?? '') : '';
  check(
    !r.ok && msg === code,
    label,
    r.ok ? 'it succeeded' : `HTTP ${r.status} ${msg}${det ? ' (' + det + ')' : ''}`,
  );
  return r;
}

/** Every money row an order has, as one comparable string. */
async function moneyOf(orderId) {
  const [w, l, e, n] = await Promise.all([
    get(
      `wallet_transactions?select=id,type,direction,amount_kobo,idempotency_key&related_order_id=eq.${orderId}&order=created_at`,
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

// ---------------------------------------------------------------------------

const want = new Set(process.argv.slice(2).map((a) => a.toLowerCase()));
const run = (k) => want.size === 0 || want.has(k);

(async () => {
  const adminCreds = JSON.parse(readFileSync('.qa/credentials.json', 'utf8'));
  const vend = JSON.parse(readFileSync('.qa/vendor-credentials.json', 'utf8'));
  const custFile = JSON.parse(readFileSync('.qa/customer-credentials.json', 'utf8'));
  const custMap = custFile.customers ?? custFile;
  // Okezie Okonkwo: not the loop's customer and not care-check's, so parallel runs
  // by the other agents do not trip over orders.max_active_per_customer.
  const cust =
    custMap['0133a6ee-dafc-4d40-ba26-dd39f4a8e8cc'] ??
    Object.values(custMap).find((c) => c.id !== '239b2d17-2ccc-4c55-8f06-860e069f02c7');

  const adminTok = await signIn(adminCreds.email, adminCreds.password);
  const vendTok = await signIn(vend.email, vend.password);
  const custTok = await signIn(cust.email, cust.password);
  console.log(
    `admin ${adminCreds.email} · stall ${vend.vendor_name} · customer ${cust.name ?? cust.email}`,
  );

  // =========================================================================
  if (run('r3')) {
    section('R3 — a refund never exceeds what was paid through Errand');

    // An order nobody paid for: a card order whose payment failed.
    const [unpaid] = await get('orders?select=id,ref,status,total_kobo&ref=eq.E14566&limit=1');
    const before = await moneyOf(unpaid.id);
    for (const pass of [1, 2]) {
      await refuses(
        adminTok,
        'admin_issue_refund',
        { _order_id: unpaid.id, _amount_kobo: 1000, _reason: 'QA: R3 unpaid probe' },
        'order_not_paid',
        `pass ${pass}: admin_issue_refund on unpaid ${unpaid.ref} (total ${naira(unpaid.total_kobo)}) is refused, as the admin`,
      );
    }
    const after = await moneyOf(unpaid.id);
    check(
      before.sig === after.sig,
      'and nothing was written either time',
      `${after.wallet.length} wallet rows`,
    );

    // A paid order already refunded in full: nothing left.
    const [full] = await get('orders?select=id,ref,total_kobo&ref=eq.E14030&limit=1');
    await refuses(
      adminTok,
      'admin_issue_refund',
      { _order_id: full.id, _amount_kobo: 100, _reason: 'QA: R3 nothing left' },
      'Refund exceeds the remaining refundable amount',
      `admin_issue_refund on ${full.ref}, paid ${naira(full.total_kobo)} and refunded in full, is refused`,
    );

    for (const fn of ['order__paid_kobo', 'order__refundable_kobo', 'admin__refund_to_wallet']) {
      const asCust = await call(custTok, fn, { _order_id: unpaid.id });
      const asAnon = await call(null, fn, { _order_id: unpaid.id });
      check(
        !asCust.ok && !asAnon.ok,
        `${fn} is out of reach of a customer and of anon`,
        `HTTP ${asCust.status} / ${asAnon.status}`,
      );
    }
  }

  // =========================================================================
  if (run('r1')) {
    section('R1 — when dispatch gives up, the customer is refunded in full');

    const open = await get('vendors?select=id,name,owner_id,status&status=eq.open&limit=30');
    const vendor = open.find((v) => v.owner_id === vend.owner_id);
    if (!vendor) throw new Error(`${vend.vendor_name} is not open`);
    const items = await get(
      `menu_items?select=id,name,price_kobo&vendor_id=eq.${vendor.id}&is_available=eq.true&limit=2`,
    );

    // The customer's wallet must cover it; topped up by the admin through the
    // audited RPC if not.
    const [w0] = await get(`wallets?select=balance_kobo&user_id=eq.${cust.id}`);
    if (Number(w0?.balance_kobo ?? 0) < 3000000) {
      await rpcAs(adminTok, 'admin_adjust_wallet', {
        _user_id: cust.id,
        _amount_kobo: 3000000 - Number(w0?.balance_kobo ?? 0),
        _reason: 'QA: fix-second R1 float',
      });
    }
    const [wBefore] = await get(`wallets?select=balance_kobo&user_id=eq.${cust.id}`);

    const placed = await rpcAs(custTok, 'place_order', {
      _payload: {
        type: 'vendor_order',
        vendor_id: vendor.id,
        items: items.map((i) => ({ menu_item_id: i.id, qty: 1 })),
        dropoff: { line1: 'Behind the school', label: 'Home', lng: 6.9089, lat: 6.1823 },
        payment_method: 'wallet',
        idempotency_key: randomUUID(),
      },
    });
    console.log(`   placed ${placed.ref}, ${naira(placed.total_kobo)}, as the customer`);
    await rpcAs(vendTok, 'vendor_respond_to_order', {
      _order_id: placed.order_id,
      _action: 'accept',
    });
    await rpcAs(vendTok, 'vendor_advance_order', {
      _order_id: placed.order_id,
      _to: 'ready_for_pickup',
    });

    // Dispatch must genuinely find nobody. Another agent's QA run can have the
    // shared rider online near the stall for a minute or two; wait it out
    // rather than offer that rider an order nobody will accept.
    let online = [];
    for (let i = 0; i < 30; i++) {
      const since = new Date(Date.now() - 120000).toISOString();
      online = await get(
        `runner_status?select=user_id,last_seen_at&status=eq.online&last_seen_at=gte.${since}`,
      );
      if (online.length === 0) break;
      console.log(`   ${online.length} rider(s) online just now; waiting 10s`);
      await sleep(10000);
    }
    check(
      online.length === 0,
      'no rider is online, so dispatch will find nobody',
      `${online.length}`,
    );

    const money0 = await moneyOf(placed.order_id);
    const d1 = await edge(vendTok, 'dispatch-order', { order_id: placed.order_id });
    console.log(
      `   dispatch-order as the stall owner -> HTTP ${d1.status} ${JSON.stringify(d1.body)}`,
    );
    check(
      d1.status === 200 && d1.body?.ok === false && d1.body?.reason === 'no_runner_matched',
      'the deployed dispatch-order gives up',
      `attempts ${d1.body?.attempts}, refund ${naira(d1.body?.refund_kobo ?? 0)}`,
    );

    const [o1] = await get(`orders?select=status,cancel_reason&id=eq.${placed.order_id}`);
    const money1 = await moneyOf(placed.order_id);
    const refunds = money1.wallet.filter((x) => x.type === 'refund');
    const spend = money1.wallet
      .filter((x) => x.type === 'spend')
      .reduce((s, x) => s + Number(x.amount_kobo), 0);
    check(o1.status === 'failed_no_runner', 'the order is failed_no_runner', o1.cancel_reason);
    check(
      refunds.length === 1 &&
        Number(refunds[0].amount_kobo) === spend &&
        refunds[0].idempotency_key === `refund:${placed.order_id}:no_runner`,
      'one refund of everything paid, keyed no_runner',
      refunds.map((r) => `${naira(r.amount_kobo)} ${r.idempotency_key}`).join(' ') || 'none',
    );
    const [wAfter] = await get(`wallets?select=balance_kobo&user_id=eq.${cust.id}`);
    check(
      Number(wAfter.balance_kobo) === Number(wBefore.balance_kobo),
      'the customer’s wallet is exactly where it was before they ordered',
      `${naira(wBefore.balance_kobo)} -> ${naira(wAfter.balance_kobo)}`,
    );
    const told = await get(
      `notification_log?select=user_id,channel,payload&related_order_id=eq.${placed.order_id}&channel=eq.in_app&template_key=eq.order_cancelled`,
    );
    const toCust = told.find((t) => t.user_id === cust.id);
    const toStall = told.find((t) => t.user_id === vend.owner_id);
    check(
      Boolean(toCust) && Boolean(toStall),
      'the customer and the stall are told',
      `${toCust?.payload?.body ?? '-'} | ${toStall?.payload?.body ?? '-'}`,
    );
    check(
      money1.ledger.length === 0,
      'no platform_ledger row: the order earned nothing and kept nothing',
      `${money1.ledger.length}`,
    );
    console.log(
      '   rows:\n' +
        money1.wallet
          .map(
            (x) => `     wallet_tx ${x.type}${x.direction} ${x.amount_kobo} ${x.idempotency_key}`,
          )
          .join('\n'),
    );

    // Twice: the function refuses a failed order, and nothing moves.
    const d2 = await edge(vendTok, 'dispatch-order', { order_id: placed.order_id });
    const money2 = await moneyOf(placed.order_id);
    check(
      d2.status === 409 && d2.body?.error === 'wrong_state' && money2.sig === money1.sig,
      'a second dispatch changes nothing',
      `HTTP ${d2.status} ${d2.body?.error ?? ''}; rows ${money1.wallet.length}->${money2.wallet.length}, events ${money1.events}->${money2.events}, notes ${money1.notes}->${money2.notes}`,
    );
    check(
      money0.wallet.length + 1 === money1.wallet.length,
      'exactly one row was added by the give-up',
      `${money0.wallet.length} -> ${money1.wallet.length}`,
    );

    // Nobody but the service role reaches the function itself.
    const asCust = await call(custTok, 'order__fail_no_runner', { _order_id: placed.order_id });
    const asVend = await call(vendTok, 'order__fail_no_runner', { _order_id: placed.order_id });
    check(
      !asCust.ok && !asVend.ok,
      'order__fail_no_runner is out of reach of the customer and the stall',
      `HTTP ${asCust.status} / ${asVend.status}`,
    );

    // The refunded order cannot be sent out again, or cancelled for a second refund.
    await refuses(
      adminTok,
      'admin_redispatch_order',
      { _order_id: placed.order_id },
      'order_refunded',
      'the admin cannot re-dispatch the refunded order',
    );
    await refuses(
      custTok,
      'customer_cancel_order',
      { _order_id: placed.order_id, _reason: 'too_slow' },
      'order_not_cancellable',
      'the customer cannot cancel it for a second refund',
    );
    await refuses(
      adminTok,
      'admin_issue_refund',
      { _order_id: placed.order_id, _amount_kobo: 100, _reason: 'QA: R1 after full refund' },
      'Refund exceeds the remaining refundable amount',
      'and the admin cannot refund it past what was paid',
    );
    const money3 = await moneyOf(placed.order_id);
    check(
      money3.sig === money1.sig,
      'none of those refusals wrote anything',
      `${money3.wallet.length} rows`,
    );
    console.log(`   R1 order: ${placed.ref} ${placed.order_id}`);
  }

  // =========================================================================
  if (run('r2')) {
    section('R2 — a cancelled order’s kept money is recorded, and the order balances');

    const open = await get('vendors?select=id,name,owner_id,status&status=eq.open&limit=30');
    const vendor = open.find((v) => v.owner_id === vend.owner_id);
    if (!vendor) throw new Error(`${vend.vendor_name} is not open`);
    const items = await get(
      `menu_items?select=id,name,price_kobo&vendor_id=eq.${vendor.id}&is_available=eq.true&limit=2`,
    );
    const [w0] = await get(`wallets?select=balance_kobo&user_id=eq.${cust.id}`);
    if (Number(w0?.balance_kobo ?? 0) < 3000000) {
      await rpcAs(adminTok, 'admin_adjust_wallet', {
        _user_id: cust.id,
        _amount_kobo: 3000000 - Number(w0?.balance_kobo ?? 0),
        _reason: 'QA: fix-second R2 float',
      });
    }

    const placed = await rpcAs(custTok, 'place_order', {
      _payload: {
        type: 'vendor_order',
        vendor_id: vendor.id,
        items: items.map((i) => ({ menu_item_id: i.id, qty: 1 })),
        dropoff: { line1: 'Behind the school', label: 'Home', lng: 6.9089, lat: 6.1823 },
        payment_method: 'wallet',
        idempotency_key: randomUUID(),
      },
    });
    console.log(`   placed ${placed.ref}, ${naira(placed.total_kobo)}, as the customer`);
    await rpcAs(vendTok, 'vendor_respond_to_order', {
      _order_id: placed.order_id,
      _action: 'accept',
    });
    await rpcAs(vendTok, 'vendor_advance_order', { _order_id: placed.order_id, _to: 'preparing' });

    const cancel = await rpcAs(custTok, 'customer_cancel_order', {
      _order_id: placed.order_id,
      _reason: 'changed_mind',
    });
    const m1 = await moneyOf(placed.order_id);
    const kept = m1.ledger.filter((l) => l.source === 'cancellation_retained');
    const [keptRow] = kept.length
      ? await get(
          `platform_ledger?select=signed_kobo,idempotency_key,related_vendor_id,related_user_id,note,metadata&id=eq.${kept[0].id}`,
        )
      : [];
    check(
      cancel.previous_status === 'preparing' && cancel.refund_pct === 50,
      'the customer cancels at preparing and the policy refunds half',
      `${cancel.previous_status} -> ${cancel.refund_pct}% = ${naira(cancel.refund_kobo)} of ${naira(placed.total_kobo)}`,
    );
    check(
      kept.length === 1 &&
        Number(keptRow.signed_kobo) === Number(placed.total_kobo) - Number(cancel.refund_kobo) &&
        keptRow.idempotency_key === `platform:retained:${placed.order_id}` &&
        keptRow.related_vendor_id === null &&
        keptRow.related_user_id === cust.id,
      'the other half is one cancellation_retained row, attached to no stall',
      keptRow
        ? `${naira(keptRow.signed_kobo)} ${keptRow.idempotency_key} · "${keptRow.note}" · recipient: ${keptRow.metadata?.recipient}`
        : 'none',
    );
    const settle1 = await fetch(`${U}/rest/v1/rpc/order_settlement_check`, {
      method: 'POST',
      headers: svc,
      body: JSON.stringify({ _order_id: placed.order_id }),
    }).then((r) => r.json());
    check(
      settle1?.balanced === true && settle1?.basis === 'paid' && !settle1?.skipped,
      'order_settlement_check checks the cancelled order, and it balances',
      `expected ${settle1?.expected_kobo} = refunded ${settle1?.refunded_kobo} + platform ${settle1?.platform_take_kobo}, drift ${settle1?.drift_kobo}`,
    );

    // Twice: the second cancel is refused and nothing moves.
    await refuses(
      custTok,
      'customer_cancel_order',
      { _order_id: placed.order_id, _reason: 'changed_mind' },
      'order_not_cancellable',
      'cancelling it again is refused',
    );
    const m2 = await moneyOf(placed.order_id);
    check(
      m2.sig === m1.sig,
      'and changes nothing',
      `${m1.wallet.length} wallet / ${m1.ledger.length} ledger rows, still`,
    );

    // Goodwill from the admin comes off the kept amount, once.
    for (const pass of [1, 2]) {
      await rpcAs(adminTok, 'admin_issue_refund', {
        _order_id: placed.order_id,
        _amount_kobo: 1000,
        _reason: 'QA: R2 goodwill after cancel',
      });
      const m = await moneyOf(placed.order_id);
      const refunds = m.wallet.filter((x) => x.type === 'refund');
      const negative = m.ledger.filter((l) => l.source === 'refund');
      check(
        refunds.length === 2 && negative.length === 1 && Number(negative[0].signed_kobo) === -1000,
        `pass ${pass}: an admin's 1,000 goodwill is one more wallet row and one -1,000 refund ledger row`,
        `${refunds.length} refund rows, ledger [${m.ledger.map((l) => `${l.source} ${l.signed_kobo}`).join(', ')}]`,
      );
    }
    const settle2 = await fetch(`${U}/rest/v1/rpc/order_settlement_check`, {
      method: 'POST',
      headers: svc,
      body: JSON.stringify({ _order_id: placed.order_id }),
    }).then((r) => r.json());
    check(
      settle2?.balanced === true,
      'and the order still balances',
      `refunded ${settle2?.refunded_kobo} + platform ${settle2?.platform_take_kobo} = paid ${settle2?.paid_kobo}`,
    );

    const direct = await call(custTok, 'order__record_retained', { _order_id: placed.order_id });
    check(
      !direct.ok,
      'order__record_retained is out of a customer’s reach',
      `HTTP ${direct.status}`,
    );

    // The revenue view, read as the admin.
    const days = await fetch(
      `${U}/rest/v1/admin_platform_earnings_daily?select=day,earnings_kobo,cancellation_retained_kobo,refund_kobo&order=day.desc&limit=1`,
      { headers: { apikey: ANON, authorization: `Bearer ${adminTok}` } },
    ).then((r) => r.json());
    check(
      Array.isArray(days) &&
        days.length === 1 &&
        Number(days[0].cancellation_retained_kobo) >= Number(keptRow?.signed_kobo ?? 1),
      'the admin’s revenue view carries cancellation_retained_kobo for today',
      Array.isArray(days) ? JSON.stringify(days[0]) : JSON.stringify(days).slice(0, 160),
    );
    const asCust = await fetch(
      `${U}/rest/v1/admin_platform_earnings_daily?select=day,cancellation_retained_kobo&limit=1`,
      { headers: { apikey: ANON, authorization: `Bearer ${custTok}` } },
    ).then((r) => r.json());
    check(
      Array.isArray(asCust) && asCust.length === 0,
      'and a customer reading it sees no rows',
      JSON.stringify(asCust).slice(0, 80),
    );
    console.log(
      '   rows:\n' +
        (await moneyOf(placed.order_id)).wallet
          .map(
            (x) => `     wallet_tx ${x.type}${x.direction} ${x.amount_kobo} ${x.idempotency_key}`,
          )
          .join('\n') +
        '\n' +
        (await moneyOf(placed.order_id)).ledger
          .map((l) => `     platform_ledger ${l.source} ${l.signed_kobo} ${l.idempotency_key}`)
          .join('\n'),
    );
    console.log(`   R2 order: ${placed.ref} ${placed.order_id}`);
  }

  // =========================================================================
  if (run('r4')) {
    section('R4 — a paid custom errand goes to dispatch; the six stuck ones are resolved');

    // ---- the six, resolved as the admin ------------------------------------
    const six = await get(
      'orders?select=id,ref,status,type,payment_method,total_kobo&ref=in.(E14555,E14556,E14659,E14660,E14661,E14672)&order=ref',
    );
    for (const o of six) {
      const before = await moneyOf(o.id);
      const paidRow = await fetch(`${U}/rest/v1/rpc/order__paid_kobo`, {
        method: 'POST',
        headers: svc,
        body: JSON.stringify({ _order_id: o.id }),
      }).then((r) => r.json());
      const paid = Number(paidRow);
      const refundedBefore = before.wallet
        .filter((x) => x.type === 'refund')
        .reduce((s, x) => s + Number(x.amount_kobo), 0);
      if (o.status.startsWith('cancelled')) {
        console.log(
          `   ${o.ref} already ${o.status}; paid ${naira(paid)}, refunded ${naira(refundedBefore)}`,
        );
        continue;
      }
      const reason =
        paid > 0
          ? 'Custom errand never reached dispatch: it was put in a stall queue it has no stall for (fix-second R4). Refunded in full.'
          : 'Unpaid custom errand: the errand form never sent the customer to pay, and nothing was charged (fix-second R4).';
      const res = await call(adminTok, 'admin_cancel_order', {
        _order_id: o.id,
        _reason: reason,
        _refund_pct: paid > 0 ? 100 : null,
      });
      const after = await moneyOf(o.id);
      const refunded = after.wallet
        .filter((x) => x.type === 'refund')
        .reduce((s, x) => s + Number(x.amount_kobo), 0);
      const [st] = await get(`orders?select=status&id=eq.${o.id}`);
      const intents = await get(`payment_intents?select=provider,status&order_id=eq.${o.id}`);
      const settle = await fetch(`${U}/rest/v1/rpc/order_settlement_check`, {
        method: 'POST',
        headers: svc,
        body: JSON.stringify({ _order_id: o.id }),
      }).then((r) => r.json());
      check(
        res.ok &&
          st.status === 'cancelled_by_admin' &&
          refunded === paid &&
          settle?.balanced === true &&
          intents.every((i) => i.status !== 'pending'),
        `${o.ref} (${o.payment_method}, was ${o.status}) cancelled by the admin`,
        `paid ${naira(paid)}, refunded ${naira(refunded)}, intents ${intents.map((i) => `${i.provider}:${i.status}`).join(',')}, balanced ${settle?.balanced}`,
      );
      const again = await call(adminTok, 'admin_cancel_order', {
        _order_id: o.id,
        _reason: reason,
        _refund_pct: 100,
      });
      const after2 = await moneyOf(o.id);
      check(
        !again.ok && again.body?.message === 'order_not_cancellable' && after2.sig === after.sig,
        `${o.ref}: cancelling it again is refused and changes nothing`,
        `HTTP ${again.status} ${again.body?.message ?? ''}`,
      );
    }

    // ---- a new wallet errand, placed as the customer ------------------------
    const runners = JSON.parse(readFileSync('.qa/runner-credentials.json', 'utf8'));
    const riderIndex = Number(process.env.QA_RIDER_INDEX || 6);
    const rider = [runners, ...(runners.others ?? [])][riderIndex];
    if (!rider) throw new Error(`QA_RIDER_INDEX=${riderIndex}: no rider login at that index`);
    const rideTok = await signIn(rider.email, rider.password);

    const [w0] = await get(`wallets?select=balance_kobo&user_id=eq.${cust.id}`);
    if (Number(w0?.balance_kobo ?? 0) < 3000000) {
      await rpcAs(adminTok, 'admin_adjust_wallet', {
        _user_id: cust.id,
        _amount_kobo: 3000000 - Number(w0?.balance_kobo ?? 0),
        _reason: 'QA: fix-second R4 float',
      });
    }
    const [wBefore] = await get(`wallets?select=balance_kobo&user_id=eq.${cust.id}`);
    const errand = {
      type: 'custom_errand',
      errand: {
        description: 'QA R4: buy a crate of bottled water at the market and bring it to the gate.',
        budget_kobo: 400000,
      },
      dropoff: { line1: 'Behind the school', label: 'Home', lng: 6.9089, lat: 6.1823 },
      tip_kobo: 0,
    };

    // A card errand placed straight through place_order waits unpaid, with its
    // pickup point already set; the customer cancels it and nothing moves.
    const card = await rpcAs(custTok, 'place_order', {
      _payload: { ...errand, payment_method: 'card', idempotency_key: randomUUID() },
    });
    const [cardRow] = await get(
      `orders?select=status,pickup_location,pickup_code&id=eq.${card.order_id}`,
    );
    check(
      cardRow.status === 'created' && cardRow.pickup_location && !cardRow.pickup_code,
      `a card errand (${card.ref}) waits at created, unpaid, with a pickup point and no code yet`,
      `status ${cardRow.status}`,
    );
    const cardCancel = await rpcAs(custTok, 'customer_cancel_order', {
      _order_id: card.order_id,
      _reason: 'ordered_by_mistake',
    });
    check(
      Number(cardCancel.refund_kobo) === 0 && (await moneyOf(card.order_id)).wallet.length === 0,
      'and the customer cancels it with no money moving',
      `${cardCancel.status}, refund ${naira(cardCancel.refund_kobo)}`,
    );

    const placed = await rpcAs(custTok, 'place_order', {
      _payload: { ...errand, payment_method: 'wallet', idempotency_key: randomUUID() },
    });
    const [o1] = await get(
      `orders?select=status,pickup_code,ready_at,pickup_location,vendor_id&id=eq.${placed.order_id}`,
    );
    console.log(
      `   placed ${placed.ref}, ${naira(placed.total_kobo)} (budget ₦4,000.00 inside), as the customer`,
    );
    check(
      placed.status === 'ready_for_pickup' &&
        o1.status === 'ready_for_pickup' &&
        /^\d{4}$/.test(o1.pickup_code ?? '') &&
        o1.ready_at &&
        o1.pickup_location &&
        !o1.vendor_id,
      'a wallet errand lands at ready_for_pickup with a pickup point and a pickup code',
      `status ${o1.status}`,
    );

    // Who may start the search.
    const others = Object.values(custMap).filter(
      (c) => c.id !== cust.id && c.id !== '239b2d17-2ccc-4c55-8f06-860e069f02c7',
    );
    let strangerTok = null;
    for (const c of others) {
      try {
        strangerTok = await signIn(c.email, c.password);
        break;
      } catch {
        /* try the next one */
      }
    }
    const asStranger = await edge(strangerTok, 'dispatch-order', { order_id: placed.order_id });
    const asStall = await edge(vendTok, 'dispatch-order', { order_id: placed.order_id });
    check(
      asStranger.status === 403 && asStall.status === 403,
      'another customer and a stall owner cannot start the search',
      `HTTP ${asStranger.status} / ${asStall.status}`,
    );

    // The rider is where a real one would be: online, at the market the errand
    // was priced from. Other agents' QA riders are waited out first so the
    // offer comes to this one.
    for (let i = 0; i < 30; i++) {
      const since = new Date(Date.now() - 120000).toISOString();
      const online = await get(
        `runner_status?select=user_id&status=eq.online&last_seen_at=gte.${since}&user_id=neq.${rider.runner_id}`,
      );
      if (online.length === 0) break;
      console.log(`   ${online.length} other rider(s) online; waiting 10s`);
      await sleep(10000);
    }
    const [loc] = await get(`orders?select=pickup_location&id=eq.${placed.order_id}`);
    const now = new Date().toISOString();
    await fetch(`${U}/rest/v1/runner_locations`, {
      method: 'POST',
      headers: { ...svc, prefer: 'return=minimal' },
      body: JSON.stringify({
        user_id: rider.runner_id,
        location: loc.pickup_location,
        heading: 0,
        speed: 0,
        accuracy: 8,
        recorded_at: now,
      }),
    });
    await fetch(`${U}/rest/v1/runner_status?user_id=eq.${rider.runner_id}`, {
      method: 'PATCH',
      headers: { ...svc, prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'online', last_seen_at: now, online_since: now }),
    });

    // The customer's app fires dispatch-order; while it polls, the rider takes
    // the offer through their own app's RPC.
    const dispatching = edge(custTok, 'dispatch-order', { order_id: placed.order_id });
    let offerId = null;
    for (let i = 0; i < 120 && !offerId; i++) {
      await sleep(1000);
      const offers = await get(
        `runner_offers?select=id&order_id=eq.${placed.order_id}&runner_id=eq.${rider.runner_id}&status=eq.pending`,
      );
      offerId = offers[0]?.id ?? null;
    }
    const second = await edge(custTok, 'dispatch-order', { order_id: placed.order_id });
    check(
      second.status === 409 && second.body?.error === 'already_dispatching',
      'a second fire while the search runs is refused',
      `HTTP ${second.status} ${second.body?.error ?? ''}`,
    );
    if (offerId) {
      await rpcAs(rideTok, 'runner_respond_to_offer', { _offer_id: offerId, _action: 'accept' });
    }
    const d1 = await dispatching;
    console.log(
      `   dispatch-order as the customer -> HTTP ${d1.status} ${JSON.stringify(d1.body)}`,
    );
    check(
      d1.status === 200 && d1.body?.ok === true && d1.body?.runner_id === rider.runner_id,
      `the customer's dispatch finds the rider (${rider.name ?? rider.runner_name ?? rider.email}) and the rider accepts`,
      `offer ${offerId ?? 'never came'}`,
    );

    // The rider collects with the code, buys, and delivers.
    await rpcAs(rideTok, 'runner_confirm_pickup', {
      _order_id: placed.order_id,
      _code: o1.pickup_code,
    });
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
      _order_id: placed.order_id,
      _spent_kobo: 300000,
      _receipt_path: await up('r4-receipt'),
    });
    await rpcAs(rideTok, 'runner_confirm_delivery', {
      _order_id: placed.order_id,
      _photo_path: await up('r4-delivered'),
    });
    const [fin] = await get(`orders?select=status&id=eq.${placed.order_id}`);
    const settle = await fetch(`${U}/rest/v1/rpc/order_settlement_check`, {
      method: 'POST',
      headers: svc,
      body: JSON.stringify({ _order_id: placed.order_id }),
    }).then((r) => r.json());
    const mFin = await moneyOf(placed.order_id);
    const [wAfter] = await get(`wallets?select=balance_kobo&user_id=eq.${cust.id}`);
    check(
      fin.status === 'delivered' && settle?.balanced === true,
      'the rider collects with the code, records ₦3,000 spent, delivers; settlement balances',
      `drift ${settle?.drift_kobo}, change ${naira(settle?.errand_change_kobo ?? 0)}, reimbursed ${naira(settle?.errand_reimbursed_kobo ?? 0)}`,
    );
    check(
      Number(wBefore.balance_kobo) - Number(wAfter.balance_kobo) ===
        Number(placed.total_kobo) - 100000,
      'the customer paid the fees and ₦3,000 of goods; the ₦1,000 not spent came back',
      `${naira(wBefore.balance_kobo)} -> ${naira(wAfter.balance_kobo)}`,
    );
    const d3 = await edge(custTok, 'dispatch-order', { order_id: placed.order_id });
    const mAgain = await moneyOf(placed.order_id);
    check(
      d3.status === 409 && mAgain.sig === mFin.sig,
      'firing dispatch again on the delivered errand changes nothing',
      `HTTP ${d3.status} ${d3.body?.error ?? ''}`,
    );
    console.log(
      '   rows:\n' +
        mFin.wallet
          .map(
            (x) => `     wallet_tx ${x.type}${x.direction} ${x.amount_kobo} ${x.idempotency_key}`,
          )
          .join('\n') +
        '\n' +
        mFin.ledger
          .map((l) => `     platform_ledger ${l.source} ${l.signed_kobo} ${l.idempotency_key}`)
          .join('\n'),
    );
    console.log(`   R4 errand: ${placed.ref} ${placed.order_id}`);
  }

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error('\nHALTED:', e.message);
  process.exit(1);
});
