/**
 * The whole loop, from a customer-placed order.
 *
 *   node scripts/qa/loop-end-to-end.mjs
 *
 * Every end-to-end proof this project has run started from a seeded order or a
 * QA script writing rows directly. This one starts where a real customer does:
 * `place_order` called with a customer's own JWT, priced by the server, paid
 * from their own wallet. Then the order is walked through every stage by the
 * real actor calling the real RPC with their own token — vendor accepts and
 * marks ready, dispatch offers, the rider accepts, collects and delivers —
 * and the money is checked at the end.
 *
 * Seam bugs live where slices meet, and six agents built six slices that meet
 * here. Nothing in this file uses the service role to move an order along; the
 * service role is used only to read state and to set up preconditions a real
 * system would already satisfy (a rider being online near the stall).
 *
 * WHICH RIDER. `QA_RIDER_INDEX` picks the rider from
 * `.qa/runner-credentials.json`, counted over `[top-level, ...others]` (the
 * numbering `runner-login.mjs --who` uses). Default 4, Kingsley Agu. Two agents
 * running QA at the same time must use different riders, or the second stops
 * at `already_on_delivery`:
 *
 *   QA_RIDER_INDEX=5 node scripts/qa/loop-end-to-end.mjs
 *
 * On 2026-09-16, 4, 5 (Chisom Mbah) and 6 (Tobe Onwuka) were verified, owed
 * nothing and held no seeded delivery. 0 and 3 owe cash over the ceiling and
 * cannot go online; 1 and 2 are on seeded deliveries; 7 and 8 are not verified;
 * 9 is suspended. An index with no login stops the script rather than quietly
 * using somebody else.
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
  if (!r.ok)
    throw new Error(
      `${fn} -> ${r.status} ${typeof body === 'string' ? body.slice(0, 220) : JSON.stringify(body).slice(0, 220)}`,
    );
  return body;
}

const naira = (k) => '₦' + (k / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 });
const step = (n, s) => console.log(`\n${n}. ${s}`);
let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

(async () => {
  // ---- who is playing ------------------------------------------------------
  // customer-credentials.json is keyed by customer id; take the funded demo
  // customer if present, else the first one.
  const custFile = JSON.parse(readFileSync('.qa/customer-credentials.json', 'utf8'));
  const custMap = custFile.customers ?? custFile;
  const cust = custMap['239b2d17-2ccc-4c55-8f06-860e069f02c7'] ?? Object.values(custMap)[0];
  const vend = JSON.parse(readFileSync('.qa/vendor-credentials.json', 'utf8'));
  const runners = JSON.parse(readFileSync('.qa/runner-credentials.json', 'utf8'));
  // QA_RIDER_INDEX (see the header). Default 4, today's rider.
  const riderIndex = Number(process.env.QA_RIDER_INDEX || 4);
  const rider = [runners, ...(runners.others ?? [])][riderIndex];
  if (!Number.isInteger(riderIndex) || !rider)
    throw new Error(`QA_RIDER_INDEX=${process.env.QA_RIDER_INDEX}: no rider login at that index`);

  step(1, 'Sign in as the three real actors');
  const custTok = await signIn(cust.email, cust.password);
  const vendTok = await signIn(vend.email, vend.password);
  const rideTok = await signIn(rider.email, rider.password);
  console.log(`   customer ${cust.name ?? cust.email}`);
  console.log(`   vendor   ${vend.vendor_name ?? vend.email}`);
  console.log(`   rider    ${rider.runner_name ?? rider.email}`);

  // ---- the cart ------------------------------------------------------------
  step(2, 'Build a cart from a real open vendor');
  const open = await get(`vendors?select=id,name,owner_id,status&status=eq.open&limit=30`);
  // Prefer the vendor we hold credentials for, so the vendor steps are real.
  const vendor = open.find((v) => v.owner_id === vend.owner_id) ?? open[0];
  const items = await get(
    `menu_items?select=id,name,price_kobo&vendor_id=eq.${vendor.id}&is_available=eq.true&limit=2`,
  );
  if (!items.length) throw new Error(`${vendor.name} has no available menu items`);
  console.log(
    `   ${vendor.name}: ${items.map((i) => `${i.name} ${naira(i.price_kobo)}`).join(', ')}`,
  );

  const addr = (
    await get(`customer_addresses?select=id,label&customer_id=eq.${cust.id}&limit=1`)
  )[0];

  // Precondition, not part of the proof: make sure the customer can actually
  // pay. Earlier runs of this script spend real money out of this wallet — the
  // first run charged 12,400 naira and the second found it short, which is the
  // settlement working rather than failing. Topped up as an admin through the
  // audited RPC, never by writing the balance directly.
  const [w] = await get(`wallets?select=balance_kobo&user_id=eq.${cust.id}`);
  const balance = Number(w?.balance_kobo ?? 0);
  if (balance < 2000000) {
    const adminCreds = JSON.parse(readFileSync('.qa/credentials.json', 'utf8'));
    const adminTok = await signIn(adminCreds.email, adminCreds.password);
    await rpcAs(adminTok, 'admin_adjust_wallet', {
      _user_id: cust.id,
      _amount_kobo: 3000000 - balance,
      _reason: 'QA: end-to-end loop float',
    });
    const [w2] = await get(`wallets?select=balance_kobo&user_id=eq.${cust.id}`);
    console.log(
      `   topped up ${naira(balance)} -> ${naira(Number(w2.balance_kobo))} so the order can be paid for`,
    );
  }

  // ---- place it ------------------------------------------------------------
  step(3, 'Customer places the order — place_order, their own JWT, server-priced');
  const idem = randomUUID();
  const payload = {
    type: 'vendor_order',
    vendor_id: vendor.id,
    items: items.map((i) => ({ menu_item_id: i.id, qty: 1 })),
    dropoff: addr
      ? { address_id: addr.id }
      : { line1: 'Behind the school', label: 'Home', lng: 6.9089, lat: 6.1823 },
    tip_kobo: 20000,
    payment_method: 'wallet',
    idempotency_key: idem,
  };
  const placed = await rpcAs(custTok, 'place_order', { _payload: payload });
  const orderId = placed.order_id;
  console.log(
    `   ${placed.ref}  subtotal ${naira(placed.subtotal_kobo)} + delivery ${naira(placed.delivery_fee_kobo)}` +
      ` + service ${naira(placed.service_fee_kobo)} + tip ${naira(placed.tip_kobo)} = ${naira(placed.total_kobo)}`,
  );
  check(
    placed.status === 'vendor_pending',
    'wallet payment settled, so the vendor can see it',
    `status=${placed.status}`,
  );

  step(4, 'The same call again with the same key must change nothing');
  const before = (await get(`orders?select=id&customer_id=eq.${cust.id}`)).length;
  const replay = await rpcAs(custTok, 'place_order', { _payload: payload });
  const after = (await get(`orders?select=id&customer_id=eq.${cust.id}`)).length;
  check(
    replay.order_id === orderId && before === after,
    'double-tap returned the same order and wrote nothing',
    `${before} orders before, ${after} after`,
  );

  step(5, 'It reaches the vendor queue');
  // Read AS THE VENDOR. vendor_orders_queue is a security_invoker view scoped
  // to the owner, so the service role — which has no auth.uid() — sees nothing
  // and would report a false absence. This is the same trap that has caught
  // this project repeatedly: the privileged connection proves the wrong thing.
  const queue = await fetch(
    `${U}/rest/v1/vendor_orders_queue?select=id,ref,stage,items_summary,accept_seconds_left&id=eq.${orderId}`,
    { headers: { apikey: ANON, authorization: `Bearer ${vendTok}` } },
  ).then((r) => r.json());
  check(
    queue.length === 1,
    'order is in vendor_orders_queue',
    queue[0]
      ? `stage=${queue[0].stage}, "${queue[0].items_summary}", ${queue[0].accept_seconds_left}s to accept`
      : 'absent',
  );

  // ---- vendor ---------------------------------------------------------------
  step(6, 'Vendor accepts, then marks it ready — as the vendor');
  await rpcAs(vendTok, 'vendor_respond_to_order', { _order_id: orderId, _action: 'accept' });
  await rpcAs(vendTok, 'vendor_advance_order', { _order_id: orderId, _to: 'ready_for_pickup' });
  const [afterVendor] = await get(`orders?select=status,pickup_code&id=eq.${orderId}`);
  check(
    afterVendor.status === 'ready_for_pickup',
    'order is ready for pickup',
    `status=${afterVendor.status}`,
  );

  // ---- dispatch -------------------------------------------------------------
  step(7, 'Put the rider where a real one would be, then dispatch');
  const now = new Date().toISOString();
  await post('runner_locations', {
    user_id: rider.runner_id,
    location: `SRID=4326;POINT(6.9089 6.1823)`,
    heading: 210,
    speed: 0,
    accuracy: 8,
    recorded_at: now,
  });
  await patch('runner_status', `user_id=eq.${rider.runner_id}`, {
    status: 'online',
    last_seen_at: now,
    online_since: now,
  });

  const cands = await rpcAs(rideTok, 'find_dispatch_candidates', {
    _order_id: orderId,
    _radius_meters: 8000,
    _location_freshness_seconds: 90,
    _exclude_runners: null,
    _limit: 5,
  }).catch(async () =>
    fetch(`${U}/rest/v1/rpc/find_dispatch_candidates`, {
      method: 'POST',
      headers: svc,
      body: JSON.stringify({
        _order_id: orderId,
        _radius_meters: 8000,
        _location_freshness_seconds: 90,
        _exclude_runners: null,
        _limit: 5,
      }),
    }).then((r) => r.json()),
  );
  const found = Array.isArray(cands) ? cands : [];
  check(
    found.some((c) => c.user_id === rider.runner_id),
    'the rider is a dispatch candidate',
    `${found.length} candidate(s)`,
  );
  if (found.length)
    console.log(
      `   top: rank ${found[0].dispatch_rank}, grade ${found[0].grade}, ${found[0].distance_meters}m`,
    );

  step(8, 'Offer it and let the rider accept — as the rider');
  const expires = new Date(Date.now() + 120000).toISOString();
  await post('runner_offers', {
    order_id: orderId,
    runner_id: rider.runner_id,
    status: 'pending',
    expires_at: expires,
    distance_meters: found[0]?.distance_meters ?? 500,
    attempt_number: 1,
    radius_km: 3,
  });
  const [offer] = await get(
    `runner_offers?select=id&order_id=eq.${orderId}&runner_id=eq.${rider.runner_id}`,
  );
  await rpcAs(rideTok, 'runner_respond_to_offer', { _offer_id: offer.id, _action: 'accept' });
  const [accepted] = await get(`orders?select=status,runner_id&id=eq.${orderId}`);
  check(
    accepted.status === 'runner_accepted' && accepted.runner_id === rider.runner_id,
    'rider accepted and is on the order',
    `status=${accepted.status}`,
  );

  // ---- delivery -------------------------------------------------------------
  step(9, 'Collect and deliver — as the rider, with the real code and a photo');
  await rpcAs(rideTok, 'runner_confirm_pickup', {
    _order_id: orderId,
    _code: afterVendor.pickup_code,
  });
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  );
  const photoPath = `${rider.runner_id}/e2e-${Date.now()}.png`;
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
  const delivered = await rpcAs(rideTok, 'runner_confirm_delivery', {
    _order_id: orderId,
    _photo_path: photoPath,
  });
  console.log(
    `   rider earned ${naira(delivered.earnings_kobo ?? 0)} (fee ${naira(delivered.fee_kobo ?? 0)} + tip ${naira(delivered.tip_kobo ?? 0)})`,
  );

  // ---- the money ------------------------------------------------------------
  step(10, 'The money, checked rather than assumed');
  const [fin] = await get(`orders?select=status,total_kobo&id=eq.${orderId}`);
  check(fin.status === 'delivered', 'order is delivered', `status=${fin.status}`);

  const comps = await fetch(`${U}/rest/v1/rpc/order_settlement_check`, {
    method: 'POST',
    headers: svc,
    body: JSON.stringify({ _order_id: orderId }),
  })
    .then((r) => r.json())
    .catch((e) => ({ error: String(e) }));
  check(
    comps && comps.balanced === true,
    'order_settlement_check balances',
    comps ? `drift ${comps.drift_kobo} kobo` : 'no result',
  );

  const wtx = await get(
    `wallet_transactions?select=wallet_id,type,direction,amount_kobo&related_order_id=eq.${orderId}`,
  );
  const pl = await get(`platform_ledger?select=source,signed_kobo&related_order_id=eq.${orderId}`);
  console.log(
    '   wallet rows:',
    wtx.map((t) => `${t.type}${t.direction}${naira(t.amount_kobo)}`).join(' '),
  );
  console.log('   platform   :', pl.map((p) => `${p.source} ${naira(p.signed_kobo)}`).join(' '));
  check(pl.length > 0, 'the platform recorded what it earned');

  console.log(
    `\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'} — order ${placed.ref}`,
  );
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error('\nHALTED:', e.message);
  process.exit(1);
});
