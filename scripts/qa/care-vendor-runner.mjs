#!/usr/bin/env node
/**
 * Stages the two states the vendor and runner apps had nothing to show before
 * the care build, so they can be driven and photographed in the real apps.
 *
 *   node scripts/qa/care-vendor-runner.mjs stage-reject
 *   node scripts/qa/care-vendor-runner.mjs check <order_id>
 *   node scripts/qa/care-vendor-runner.mjs stage-cancel
 *   node scripts/qa/care-vendor-runner.mjs cancel <order_id>
 *
 * `care-check.mjs` already proves the RPCs as the real actors end to end. This
 * is the other half: it sets a real order up and then gets out of the way, so
 * that the thing being proved is the *screen* — the vendor taps "Can't take
 * this order" in the vendor app, and the rider's delivery screen is what has to
 * notice the customer cancelling underneath it.
 *
 *   stage-reject  places a paid order and has the vendor accept it, which is
 *                 the state the decline drawer appears in. Prints the order.
 *   check         reads back what the app's tap did: the status, the customer's
 *                 wallet, the `platform_ledger` refund row, and — as the vendor,
 *                 because `vendor_orders_queue` is `security_invoker` and answers
 *                 only whoever asks — which tab the order now sits in.
 *   stage-cancel  walks an order all the way to the rider holding it, so the
 *                 runner app has a live delivery on screen.
 *   cancel        cancels it as the customer, through the REST API with the
 *                 customer's own JWT. Never the service role: a superuser has no
 *                 `auth.uid()` and would prove nothing about who may do this.
 *
 * The customer is demo customer 7, ordered by `user_id` the way
 * `customer-login.mjs --list` prints them. The rider is `others[3]` in
 * `.qa/runner-credentials.json` — Kingsley Agu, the same rider `care-check.mjs`
 * uses, reached by `node scripts/qa/runner-login.mjs --who 4` (that script counts
 * the top-level identity as 0, so its `--who 4` is `others[3]`). Sign the runner
 * app in the same way or the screenshots will be of somebody else's day.
 * `QA_RIDER_INDEX=<n>` swaps in another rider (same numbering as `--who`), so a
 * second agent running QA at the same time does not collide on
 * `already_on_delivery`.
 *
 * Not the top-level demo rider: `runner_set_status` refuses that one with
 * `debt_ceiling` — they are holding ₦7,995 of Errand's cash from cash orders —
 * so they cannot be put back online to be offered anything. (Note that
 * `runner_debt_summary` reports zero for them to the service role, because it is
 * `security_invoker` and there is no `auth.uid()` there. The trigger is right and
 * the superuser read is not.)
 *
 * Exit 0 when the step did what it says, 1 otherwise.
 */
import { readFileSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const [, , command, argument] = process.argv;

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
const U = (env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SRV = env.SUPABASE_SERVICE_ROLE_KEY;
if (!U || !ANON || !SRV) {
  console.error('✗ .env.local is missing NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY / SERVICE_ROLE_KEY');
  process.exit(1);
}

const svc = { apikey: SRV, authorization: `Bearer ${SRV}`, 'content-type': 'application/json' };
const naira = (k) => '₦' + (Number(k ?? 0) / 100).toLocaleString('en-NG');

const creds = (f) => {
  if (!existsSync(f)) throw new Error(`${f} is missing. Copy it from a checkout that has it.`);
  return JSON.parse(readFileSync(f, 'utf8'));
};

/** Service-role read. Setting up a precondition and reading state back, never an RPC. */
async function get(path) {
  const r = await fetch(`${U}/rest/v1/${path}`, { headers: svc });
  const j = await r.json();
  if (!Array.isArray(j))
    throw new Error(`${path.split('?')[0]}: ${JSON.stringify(j).slice(0, 200)}`);
  return j;
}
async function post(table, body) {
  const r = await fetch(`${U}/rest/v1/${table}`, {
    method: 'POST',
    headers: { ...svc, prefer: 'return=minimal' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`POST ${table}: ${(await r.text()).slice(0, 200)}`);
}
async function patch(table, query, body) {
  const r = await fetch(`${U}/rest/v1/${table}?${query}`, {
    method: 'PATCH',
    headers: { ...svc, prefer: 'return=minimal' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`PATCH ${table}: ${(await r.text()).slice(0, 200)}`);
}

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

/** An RPC as a real signed-in person, with their own JWT. */
async function call(token, fn, args) {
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
  return { ok: r.ok, status: r.status, body };
}
async function rpcAs(token, fn, args) {
  const r = await call(token, fn, args);
  if (!r.ok) {
    const b = typeof r.body === 'string' ? r.body : JSON.stringify(r.body);
    throw new Error(`${fn} -> ${r.status} ${b.slice(0, 240)}`);
  }
  return r.body;
}
/** A table read as a real signed-in person — `security_invoker` views need this. */
async function getAs(token, path) {
  const r = await fetch(`${U}/rest/v1/${path}`, {
    headers: { apikey: ANON, authorization: `Bearer ${token}` },
  });
  return r.json();
}

// ---------------------------------------------------------------------------

/** Demo customer 7, by the same `user_id` ordering `customer-login.mjs` uses. */
const WHO = 7;
/**
 * `runner-login.mjs --who 4` — see the header for why not the default rider.
 * `QA_RIDER_INDEX` overrides it (same numbering, `[top-level, ...others]`) so two
 * agents running QA at once do not share a rider; sign the runner app in with
 * the same `--who`. See `loop-end-to-end.mjs` for which indexes can ride.
 */
const RIDER_WHO = Number(process.env.QA_RIDER_INDEX || 4);

async function people() {
  const vend = creds('.qa/vendor-credentials.json');
  const runnerCreds = creds('.qa/runner-credentials.json');
  const runners = [runnerCreds, ...(runnerCreds.others ?? [])][RIDER_WHO];
  if (!Number.isInteger(RIDER_WHO) || !runners)
    throw new Error(`QA_RIDER_INDEX=${process.env.QA_RIDER_INDEX}: no rider login at that index`);
  const adminCreds = creds('.qa/credentials.json');
  const customerCreds = creds('.qa/customer-credentials.json');

  const rows = await get('user_roles?select=user_id&role=eq.customer&order=user_id.asc&limit=200');
  const customerId = rows[WHO]?.user_id;
  if (!customerId) throw new Error(`no demo customer at index ${WHO}`);
  const cust = customerCreds.customers?.[customerId];
  if (!cust?.email || !cust?.password) {
    throw new Error(
      `demo customer ${customerId} has no QA identity yet. Run: node scripts/qa/customer-login.mjs --who ${WHO} --no-verify`,
    );
  }

  return {
    vendorTok: await signIn(vend.email, vend.password),
    riderTok: await signIn(runners.email, runners.password),
    custTok: await signIn(cust.email, cust.password),
    adminTok: await signIn(adminCreds.email, adminCreds.password),
    vendorOwner: vend.owner_id,
    rider: runners,
    customer: { id: customerId, name: cust.name, email: cust.email },
  };
}

async function wallet(userId) {
  const [w] = await get(`wallets?select=balance_kobo&user_id=eq.${userId}`);
  return Number(w?.balance_kobo ?? 0);
}

/** Top the customer up through the audited admin RPC, as the admin. */
async function fund(adminTok, userId, target) {
  const have = await wallet(userId);
  if (have >= target) return have;
  await rpcAs(adminTok, 'admin_adjust_wallet', {
    _user_id: userId,
    _amount_kobo: target - have,
    _reason: 'QA: care vendor+runner proof float',
  });
  return target;
}

async function placeOrder(p) {
  const open = await get('vendors?select=id,name,owner_id,status&status=eq.open&limit=30');
  const vendor = open.find((v) => v.owner_id === p.vendorOwner) ?? open[0];
  const items = await get(
    `menu_items?select=id,name,price_kobo&vendor_id=eq.${vendor.id}&is_available=eq.true&limit=2`,
  );
  if (!items.length) throw new Error(`${vendor.name} has no available menu items`);

  await fund(p.adminTok, p.customer.id, 8_000_000);

  // A run that died halfway can leave this customer at the live-order cap.
  const stale = await get(
    `orders?select=id&customer_id=eq.${p.customer.id}` +
      '&status=in.(created,vendor_pending,vendor_accepted,preparing,ready_for_pickup,runner_offered,runner_accepted)',
  );
  for (const o of stale) {
    await call(p.custTok, 'customer_cancel_order', { _order_id: o.id, _reason: 'other' });
  }
  if (stale.length) console.log(`   cleared ${stale.length} live order(s) from an earlier run`);

  const order = await rpcAs(p.custTok, 'place_order', {
    _payload: {
      type: 'vendor_order',
      vendor_id: vendor.id,
      items: items.map((i) => ({ menu_item_id: i.id, qty: 1 })),
      dropoff: { line1: 'Behind the school', label: 'Home', lng: 6.9089, lat: 6.1823 },
      payment_method: 'wallet',
      idempotency_key: randomUUID(),
    },
  });
  return { vendor, order };
}

/** Put the rider next to the stall, online, and hand them the order. */
async function giveToRider(p, orderId) {
  await rpcAs(p.vendorTok, 'vendor_advance_order', {
    _order_id: orderId,
    _to: 'ready_for_pickup',
  });
  const now = new Date().toISOString();
  await post('runner_locations', {
    user_id: p.rider.runner_id,
    location: 'SRID=4326;POINT(6.9089 6.1823)',
    heading: 210,
    speed: 0,
    accuracy: 8,
    recorded_at: now,
  });
  await patch('runner_status', `user_id=eq.${p.rider.runner_id}`, {
    status: 'online',
    last_seen_at: now,
    online_since: now,
  });
  await post('runner_offers', {
    order_id: orderId,
    runner_id: p.rider.runner_id,
    status: 'pending',
    expires_at: new Date(Date.now() + 180_000).toISOString(),
    distance_meters: 500,
    attempt_number: 1,
    radius_km: 3,
  });
  const [offer] = await get(
    `runner_offers?select=id&order_id=eq.${orderId}&runner_id=eq.${p.rider.runner_id}&status=eq.pending`,
  );
  await rpcAs(p.riderTok, 'runner_respond_to_offer', { _offer_id: offer.id, _action: 'accept' });
}

// ---------------------------------------------------------------------------

async function stageReject() {
  const p = await people();
  const { vendor, order } = await placeOrder(p);
  await rpcAs(p.vendorTok, 'vendor_respond_to_order', {
    _order_id: order.order_id,
    _action: 'accept',
  });
  const [o] = await get(`orders?select=status,ref,total_kobo&id=eq.${order.order_id}`);
  console.log('\n  Staged for the vendor decline drawer');
  console.log(`   order      ${o.ref}  ${order.order_id}`);
  console.log(`   stall      ${vendor.name}`);
  console.log(`   customer   ${p.customer.name}  ${p.customer.id}`);
  console.log(`   status     ${o.status}`);
  console.log(`   total      ${naira(o.total_kobo)}`);
  console.log(`   wallet     ${naira(await wallet(p.customer.id))} before the decline\n`);
}

async function stageCancel() {
  const p = await people();
  const { order } = await placeOrder(p);
  await rpcAs(p.vendorTok, 'vendor_respond_to_order', {
    _order_id: order.order_id,
    _action: 'accept',
  });
  await giveToRider(p, order.order_id);
  const [o] = await get(`orders?select=status,ref,total_kobo&id=eq.${order.order_id}`);
  const active = await getAs(p.riderTok, 'runner_active_delivery?select=order_id,ref,step,status');
  console.log('\n  Staged under the rider');
  console.log(`   order      ${o.ref}  ${order.order_id}`);
  console.log(`   rider      ${p.rider.runner_name ?? p.rider.name}  ${p.rider.runner_id}`);
  console.log(`   status     ${o.status}`);
  console.log(
    `   rider sees ${Array.isArray(active) ? active.map((a) => `${a.ref} step=${a.step}`).join(', ') || 'nothing' : 'unreadable'}\n`,
  );
}

async function cancelAsCustomer(orderId) {
  const p = await people();
  const before = await wallet(p.customer.id);
  const result = await rpcAs(p.custTok, 'customer_cancel_order', {
    _order_id: orderId,
    _reason: 'changed_mind',
  });
  const after = await wallet(p.customer.id);
  const active = await getAs(p.riderTok, 'runner_active_delivery?select=order_id,ref');
  const told = await get(
    `notification_log?select=template_key,payload&related_order_id=eq.${orderId}&user_id=eq.${p.rider.runner_id}`,
  );
  console.log('\n  The customer cancelled it, with their own JWT');
  console.log(`   order      ${result.ref}  ${orderId}`);
  console.log(`   was        ${result.previous_status}  →  ${result.status}`);
  console.log(`   refund     ${naira(result.refund_kobo)} (${result.refund_pct}%)`);
  console.log(`   wallet     ${naira(before)}  →  ${naira(after)}`);
  console.log(
    `   rider now  ${Array.isArray(active) ? (active.length ? active.map((a) => a.ref).join(', ') : 'no active delivery') : 'unreadable'}`,
  );
  console.log(
    `   told       ${told.map((n) => `${n.template_key} (by ${n.payload?.by ?? '?'})`).join(', ') || 'nothing'}\n`,
  );
}

async function check(orderId) {
  const p = await people();
  const [o] = await get(
    `orders?select=ref,status,total_kobo,cancel_reason,cancelled_at&id=eq.${orderId}`,
  );
  const ledger = await get(
    `platform_ledger?select=signed_kobo,source&related_order_id=eq.${orderId}&source=eq.refund`,
  );
  const refunds = await get(
    `wallet_transactions?select=amount_kobo,type,status,note&related_order_id=eq.${orderId}&type=eq.refund`,
  );
  const queue = await getAs(
    p.vendorTok,
    `vendor_orders_queue?select=id,stage,status&id=eq.${orderId}`,
  );
  const events = await get(
    `order_events?select=type,payload&order_id=eq.${orderId}&order=created_at.asc`,
  );

  console.log('\n  What the app did');
  console.log(`   order      ${o.ref}  ${orderId}`);
  console.log(`   status     ${o.status}   reason: ${o.cancel_reason ?? '—'}`);
  console.log(`   total      ${naira(o.total_kobo)}`);
  console.log(`   customer   wallet now ${naira(await wallet(p.customer.id))}`);
  console.log(
    `   refunded   ${refunds.map((r) => `${naira(r.amount_kobo)} ${r.status}`).join(', ') || 'nothing'}`,
  );
  console.log(
    `   ledger     ${ledger.map((l) => `${naira(l.signed_kobo)} ${l.source}`).join(', ') || 'no refund row'}`,
  );
  console.log(
    `   vendor tab ${Array.isArray(queue) && queue[0] ? `stage=${queue[0].stage}` : 'absent / unreadable'}`,
  );
  console.log(`   events     ${events.map((e) => e.type).join(' → ')}\n`);
}

// ---------------------------------------------------------------------------

const COMMANDS = {
  'stage-reject': () => stageReject(),
  'stage-cancel': () => stageCancel(),
  cancel: () => {
    if (!argument) throw new Error('cancel needs an order id');
    return cancelAsCustomer(argument);
  },
  check: () => {
    if (!argument) throw new Error('check needs an order id');
    return check(argument);
  },
};

const run = COMMANDS[command];
if (!run) {
  console.error(
    `Usage: node scripts/qa/care-vendor-runner.mjs <${Object.keys(COMMANDS).join('|')}> [order_id]`,
  );
  process.exit(1);
}
run().catch((e) => {
  console.error(`✗ ${e.message}`);
  process.exit(1);
});
