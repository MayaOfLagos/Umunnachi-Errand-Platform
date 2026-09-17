/**
 * F6 — settlement charges the rate the stall's billing page shows, proven as
 * the real actors through PostgREST.
 *
 *   node scripts/qa/f6-vendor-rate.mjs                               # Chef Obinna's Grill and Eke Market Fresh
 *   node scripts/qa/f6-vendor-rate.mjs --vendor "Eke Market Fresh"
 *   node scripts/qa/f6-vendor-rate.mjs --order <uuid>                # verify an order that is already delivered
 *   QA_RIDER_INDEX=5 node scripts/qa/f6-vendor-rate.mjs               # another rider
 *
 * `QA_RIDER_INDEX` picks the rider from `.qa/runner-credentials.json`, counted
 * over `[top-level, ...others]`; default 4, Kingsley Agu. Two agents running QA
 * at once must use different riders or one stops at `already_on_delivery`. See
 * `loop-end-to-end.mjs` for which indexes can ride.
 *
 * Why this exists, when `scripts/qa/f6-vendor-rate.test.sql` already passes:
 * that file runs as the superuser, where every grant is a no-op and `auth.uid()`
 * is whatever the test says it is. The defect F6 closes is an ACCESS defect —
 * `vendor_billing_resolve` returns zero rows to a rider, and settlement runs as
 * the rider — so the only proof that counts is a delivery settled by a rider's
 * own JWT through the REST API. A test written as an admin would pass while the
 * bug is live.
 *
 * For each stall: the customer places and pays (their JWT), the owner accepts
 * and marks it ready (the owner's JWT), the rider accepts, collects and delivers
 * (the rider's JWT). The expected rate is what the OWNER'S billing page reads —
 * `vendor_billing_resolve` called with the owner's JWT — and the assertion is on
 * the `vendor_commission` ledger row, the `delivered` event payload, the vendor
 * wallet note and `order_settlement_check`. Then the rider tries to deliver it
 * again, and nothing changes.
 *
 * The service role is used only to read state and to set the preconditions a
 * real system would already satisfy (a rider online near the stall, an offer).
 * Each run leaves one real delivered order per stall behind, exactly as
 * `loop-end-to-end.mjs` does: a settled order's money rows are not deletable
 * without unbalancing the wallets they credited.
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

const argv = process.argv.slice(2);
const argVal = (flag) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : null;
};
const onlyVendor = argVal('--vendor');
const onlyOrder = argVal('--order');

const svc = { apikey: SRV, authorization: `Bearer ${SRV}`, 'content-type': 'application/json' };
const get = async (p) => {
  const r = await fetch(`${U}/rest/v1/${p}`, { headers: svc });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(`${p.split('?')[0]}: ${JSON.stringify(j).slice(0, 200)}`);
  return j;
};
const patch = async (t, q, body) => {
  const r = await fetch(`${U}/rest/v1/${t}?${q}`, {
    method: 'PATCH',
    headers: { ...svc, prefer: 'return=minimal' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`PATCH ${t}: ${(await r.text()).slice(0, 200)}`);
};
const post = async (t, body) => {
  const r = await fetch(`${U}/rest/v1/${t}`, {
    method: 'POST',
    headers: { ...svc, prefer: 'return=minimal' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`POST ${t}: ${(await r.text()).slice(0, 200)}`);
};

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

/** Call an RPC as a real signed-in person, never as the service role. */
async function rpcAs(token, fn, args) {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(args ?? {}),
  });
  const text = await r.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  if (!r.ok) {
    const e = new Error(
      `${fn} -> ${r.status} ${typeof body === 'string' ? body.slice(0, 220) : JSON.stringify(body).slice(0, 220)}`,
    );
    e.body = body;
    throw e;
  }
  return body;
}

const naira = (k) => '₦' + (Number(k) / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 });
let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

async function snapshot(orderId) {
  const wtx = await get(
    `wallet_transactions?select=id,wallet_id,type,direction,amount_kobo,note,idempotency_key&related_order_id=eq.${orderId}&order=created_at`,
  );
  const pl = await get(
    `platform_ledger?select=id,source,signed_kobo,note,idempotency_key&related_order_id=eq.${orderId}&order=created_at`,
  );
  return { wtx, pl };
}

async function verify(orderId, expect) {
  const [o] = await get(
    `orders?select=id,ref,status,subtotal_kobo,total_kobo,vendor_id&id=eq.${orderId}`,
  );
  const snap = await snapshot(orderId);
  const comm = snap.pl
    .filter((p) => p.source === 'vendor_commission')
    .reduce((s, p) => s + Number(p.signed_kobo), 0);
  const [ev] = await get(
    `order_events?select=payload,actor_id&order_id=eq.${orderId}&type=eq.delivered&order=created_at.desc&limit=1`,
  );
  const earning = snap.wtx.find((t) => t.idempotency_key === `vendor-earning:${orderId}`);
  const chk = await fetch(`${U}/rest/v1/rpc/order_settlement_check`, {
    method: 'POST',
    headers: svc,
    body: JSON.stringify({ _order_id: orderId }),
  }).then((r) => r.json());

  console.log(`   ledger rows for ${o.ref}:`);
  for (const p of snap.pl)
    console.log(
      `     platform_ledger  ${p.source.padEnd(18)} ${String(p.signed_kobo).padStart(9)}  ${p.note ?? ''}`,
    );
  for (const t of snap.wtx)
    console.log(
      `     wallet_tx        ${(t.type + t.direction).padEnd(18)} ${String(t.amount_kobo).padStart(9)}  ${t.note ?? ''}`,
    );

  if (expect) {
    const want = Math.round((Number(o.subtotal_kobo) * Number(expect.fee_pct)) / 100);
    check(
      comm === want,
      `vendor_commission is ${expect.fee_pct}% of the subtotal (${expect.fee_source})`,
      `subtotal ${o.subtotal_kobo}, want ${want}, ledger ${comm}`,
    );
    check(
      ev &&
        Number(ev.payload.fee_pct) === Number(expect.fee_pct) &&
        ev.payload.fee_source === expect.fee_source,
      'the delivered event carries fee_pct and fee_source',
      ev
        ? `fee_pct=${ev.payload.fee_pct} fee_source=${ev.payload.fee_source}`
        : 'no delivered event',
    );
  }
  check(
    !earning || (earning.note ?? '').includes(expect ? expect.fee_source : ''),
    'the vendor wallet note names the rate and its source',
    earning ? `"${earning.note}"` : 'no vendor earning row (subtotal fully commissioned or zero)',
  );
  check(
    chk && chk.balanced === true,
    'order_settlement_check balances',
    `drift ${chk?.drift_kobo}`,
  );
  return { o, snap, ev };
}

(async () => {
  const custFile = JSON.parse(readFileSync('.qa/customer-credentials.json', 'utf8'));
  const custMap = custFile.customers ?? custFile;
  const cust = custMap['239b2d17-2ccc-4c55-8f06-860e069f02c7'] ?? Object.values(custMap)[0];
  const vendFile = JSON.parse(readFileSync('.qa/vendor-credentials.json', 'utf8'));
  const vendors = [vendFile, ...(vendFile.others ?? [])];
  const runners = JSON.parse(readFileSync('.qa/runner-credentials.json', 'utf8'));
  const riderIndex = Number(process.env.QA_RIDER_INDEX || 4);
  const rider = [runners, ...(runners.others ?? [])][riderIndex];
  if (!Number.isInteger(riderIndex) || !rider)
    throw new Error(`QA_RIDER_INDEX=${process.env.QA_RIDER_INDEX}: no rider login at that index`);

  if (onlyOrder) {
    console.log(`\nVerify an already-delivered order ${onlyOrder}`);
    const [o] = await get(`orders?select=vendor_id&id=eq.${onlyOrder}`);
    const v = vendors.find((x) => x.vendor_id === o.vendor_id);
    const ownerTok = await signIn(v.email, v.password);
    const [bill] = await rpcAs(ownerTok, 'vendor_billing_resolve', { _vendor_id: o.vendor_id });
    await verify(onlyOrder, bill);
    console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
    process.exit(failures === 0 ? 0 : 1);
  }

  const names = onlyVendor ? [onlyVendor] : ["Chef Obinna's Grill", 'Eke Market Fresh'];
  const custTok = await signIn(cust.email, cust.password);
  const rideTok = await signIn(rider.email, rider.password);
  const riderId = rider.runner_id;

  // Precondition: the customer can pay. Topped up as an admin through the
  // audited RPC, never by writing the balance.
  const [w] = await get(`wallets?select=balance_kobo&user_id=eq.${cust.id}`);
  if (Number(w?.balance_kobo ?? 0) < 4000000) {
    const adminCreds = JSON.parse(readFileSync('.qa/credentials.json', 'utf8'));
    const adminTok = await signIn(adminCreds.email, adminCreds.password);
    await rpcAs(adminTok, 'admin_adjust_wallet', {
      _user_id: cust.id,
      _amount_kobo: 5000000 - Number(w?.balance_kobo ?? 0),
      _reason: 'QA: F6 vendor rate proof float',
    });
  }

  for (const name of names) {
    const v = vendors.find((x) => x.vendor_name === name);
    if (!v) throw new Error(`no credentials for ${name}`);
    console.log(`\n=== ${name} ===`);
    const ownerTok = await signIn(v.email, v.password);

    // The number the owner's billing page shows, read with the owner's JWT.
    const [bill] = await rpcAs(ownerTok, 'vendor_billing_resolve', { _vendor_id: v.vendor_id });
    console.log(`   billing page reads ${bill.fee_pct}% (${bill.fee_source}), mode ${bill.mode}`);

    // And what the same resolver says to the rider: nothing. This is the bug.
    const riderView = await rpcAs(rideTok, 'vendor_billing_resolve', {
      _vendor_id: v.vendor_id,
    }).catch((e) => ({ error: e.message }));
    check(
      Array.isArray(riderView) && riderView.length === 0,
      'vendor_billing_resolve returns no row to the rider (why settlement must not call it)',
      Array.isArray(riderView) ? `${riderView.length} row(s)` : riderView.error,
    );
    const riderInternal = await rpcAs(rideTok, 'vendor__fee_pct', {
      _vendor_id: v.vendor_id,
    }).catch((e) => ({ error: e.message }));
    check(
      !Array.isArray(riderInternal),
      'vendor__fee_pct is not callable by the rider through REST',
      Array.isArray(riderInternal) ? 'CALLABLE' : riderInternal.error.slice(0, 80),
    );

    // A food stall sells `menu_items`; a grocery stall like Eke Market Fresh sells
    // `inventory_items`. A cart line names one or the other.
    let lines = (
      await get(`menu_items?select=id&vendor_id=eq.${v.vendor_id}&is_available=eq.true&limit=2`)
    ).map((i) => ({ menu_item_id: i.id, qty: 1 }));
    if (!lines.length)
      lines = (
        await get(
          `inventory_items?select=id&vendor_id=eq.${v.vendor_id}&is_available=eq.true&limit=2`,
        )
      ).map((i) => ({ inventory_item_id: i.id, qty: 1 }));
    if (!lines.length) throw new Error(`${name} has nothing available to order`);
    const addr = (await get(`customer_addresses?select=id&customer_id=eq.${cust.id}&limit=1`))[0];

    const payload = {
      type: 'vendor_order',
      vendor_id: v.vendor_id,
      items: lines,
      dropoff: addr
        ? { address_id: addr.id }
        : { line1: 'Behind the school', label: 'Home', lng: 6.9089, lat: 6.1823 },
      tip_kobo: 0,
      payment_method: 'wallet',
      idempotency_key: randomUUID(),
    };
    const placed = await rpcAs(custTok, 'place_order', { _payload: payload });
    const orderId = placed.order_id;
    console.log(
      `   ${placed.ref} placed as the customer, subtotal ${naira(placed.subtotal_kobo)}, total ${naira(placed.total_kobo)}`,
    );

    await rpcAs(ownerTok, 'vendor_respond_to_order', { _order_id: orderId, _action: 'accept' });
    await rpcAs(ownerTok, 'vendor_advance_order', { _order_id: orderId, _to: 'ready_for_pickup' });
    const [ready] = await get(`orders?select=status,pickup_code&id=eq.${orderId}`);
    check(
      ready.status === 'ready_for_pickup',
      'accepted and ready, as the owner',
      `status=${ready.status}`,
    );

    const now = new Date().toISOString();
    await post('runner_locations', {
      user_id: riderId,
      location: 'SRID=4326;POINT(6.9089 6.1823)',
      heading: 210,
      speed: 0,
      accuracy: 8,
      recorded_at: now,
    });
    await patch('runner_status', `user_id=eq.${riderId}`, {
      status: 'online',
      last_seen_at: now,
      online_since: now,
    });
    await post('runner_offers', {
      order_id: orderId,
      runner_id: riderId,
      status: 'pending',
      expires_at: new Date(Date.now() + 120000).toISOString(),
      distance_meters: 500,
      attempt_number: 1,
      radius_km: 3,
    });
    const [offer] = await get(
      `runner_offers?select=id&order_id=eq.${orderId}&runner_id=eq.${riderId}`,
    );
    await rpcAs(rideTok, 'runner_respond_to_offer', { _offer_id: offer.id, _action: 'accept' });
    await rpcAs(rideTok, 'runner_confirm_pickup', { _order_id: orderId, _code: ready.pickup_code });

    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64',
    );
    const photoPath = `${riderId}/f6-${Date.now()}.png`;
    await fetch(`${U}/storage/v1/object/runner-media/${photoPath}`, {
      method: 'POST',
      headers: {
        apikey: SRV,
        authorization: `Bearer ${SRV}`,
        'content-type': 'image/png',
        'x-upsert': 'true',
      },
      body: png,
    });

    // THE SETTLEMENT, as the rider.
    const delivered = await rpcAs(rideTok, 'runner_confirm_delivery', {
      _order_id: orderId,
      _photo_path: photoPath,
    });
    check(
      delivered.status === 'delivered',
      'runner_confirm_delivery as the rider, through REST',
      `status=${delivered.status}`,
    );

    const first = await verify(orderId, bill);
    check(
      first.ev?.actor_id === riderId,
      'the delivered event was written by the rider',
      `actor ${first.ev?.actor_id}`,
    );

    // Run it again. The rider cannot settle it twice, and nothing moves.
    const again = await rpcAs(rideTok, 'runner_confirm_delivery', {
      _order_id: orderId,
      _photo_path: photoPath,
    }).catch((e) => ({ error: e.message }));
    const second = await snapshot(orderId);
    const sum = (rows, k) => rows.reduce((s, r) => s + Number(r[k]), 0);
    check(
      Boolean(again.error) &&
        second.pl.length === first.snap.pl.length &&
        second.wtx.length === first.snap.wtx.length &&
        sum(second.pl, 'signed_kobo') === sum(first.snap.pl, 'signed_kobo') &&
        sum(second.wtx, 'amount_kobo') === sum(first.snap.wtx, 'amount_kobo'),
      'second delivery attempt changed nothing',
      `${again.error ? again.error.slice(0, 60) : 'NO ERROR'}; ledger ${first.snap.pl.length}->${second.pl.length} rows, wallet ${first.snap.wtx.length}->${second.wtx.length} rows`,
    );
  }

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error('\nHALTED:', e.message);
  process.exit(1);
});
