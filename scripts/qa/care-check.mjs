#!/usr/bin/env node
/**
 * The care build, proved as the people it is for.
 *
 *   node scripts/qa/care-check.mjs
 *
 * Cancel, vendor reject, dispute and referrals, every one of them driven
 * through the REST API with a real person's JWT. `supabase db query --linked`
 * connects as a superuser: every `revoke` is a no-op there, RLS is bypassed and
 * `auth.uid()` is null, so a dry run can prove arithmetic and can never prove
 * access. Nothing in this file calls an RPC as the service role. The service
 * role is used only to read state back, to set up preconditions a real system
 * would already satisfy (a rider being online near the stall), and to age one
 * order's `delivered_at` so the dispute window can be seen closing.
 *
 * WHO PLAYS
 *
 *   actor    care-actor@customer.errand.demo — created on the first run and
 *            reused after it. Cancels, is refused, disputes. Ends every run
 *            with no live order, so the next run starts clean.
 *   invitee  care-invitee-<epoch> — must be brand new every run, because the
 *            whole point of `customer_apply_referral_code` is that it refuses
 *            anybody who has already ordered. Places the two orders that prove
 *            a referral credits once and only once. Cannot be deleted
 *            afterwards: `orders.customer_id` is ON DELETE RESTRICT, and an
 *            order that was really delivered cannot be unwound without
 *            unpaying a real vendor and a real rider.
 *   referrer care-referrer-<epoch> — owns the code. Never orders, so it IS
 *            deleted at the end, along with any referrer left behind by a run
 *            that died halfway.
 *   vendor   from .qa/vendor-credentials.json
 *   rider    from .qa/runner-credentials.json, index `QA_RIDER_INDEX` over
 *            `[top-level, ...others]` (default 4, Kingsley Agu). Two agents
 *            running at once must pick different riders, or one stops at
 *            `already_on_delivery`: `QA_RIDER_INDEX=5 node scripts/qa/care-check.mjs`.
 *            See `loop-end-to-end.mjs` for which indexes can ride.
 *   admin    from .qa/credentials.json — tops up wallets through the audited
 *            RPC and reads the dispute queue.
 *
 * Seven real orders per run, three of them delivered for real. That is the price
 * of proving a money path as the people who use it, and it is the same price
 * `loop-end-to-end.mjs` pays.
 *
 * Exit 0 when every check passes, 1 otherwise.
 */
import { readFileSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

// ---------------------------------------------------------------------------
// Plumbing
// ---------------------------------------------------------------------------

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
  console.error('✗ .env.local is missing NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY / SERVICE_ROLE_KEY');
  process.exit(1);
}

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

/** Call an RPC as a real signed-in person, and hand back whatever came out. */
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

/** Call an RPC and insist it worked. */
async function rpcAs(token, fn, args) {
  const r = await call(token, fn, args);
  if (!r.ok)
    throw new Error(
      `${fn} -> ${r.status} ${typeof r.body === 'string' ? r.body.slice(0, 240) : JSON.stringify(r.body).slice(0, 240)}`,
    );
  return r.body;
}

const naira = (k) => '₦' + (Number(k) / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 });
const step = (n, s) => console.log(`\n${n}. ${s}`);

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? '✓' : '✗'}  ${label}${detail ? '  —  ' + detail : ''}`);
  if (!ok) failures++;
};

/** Assert that an RPC refuses with a particular error code. */
async function refuses(token, fn, args, code, label) {
  const r = await call(token, fn, args);
  const msg = typeof r.body === 'object' && r.body ? (r.body.message ?? '') : String(r.body);
  const detail = typeof r.body === 'object' && r.body ? (r.body.details ?? '') : '';
  check(
    !r.ok && msg === code,
    label ?? `${fn} refuses with ${code}`,
    r.ok ? 'it succeeded' : `${msg}${detail ? ' (' + String(detail).slice(0, 40) + ')' : ''}`,
  );
  return r;
}

// ---------------------------------------------------------------------------
// Throwaway people
// ---------------------------------------------------------------------------

const admin = (path, init = {}) =>
  fetch(`${U}${path}`, {
    ...init,
    headers: { ...svc, ...(init.headers ?? {}) },
  });

async function findUserByEmail(email) {
  const r = await admin(`/auth/v1/admin/users?page=1&per_page=200`);
  if (!r.ok) throw new Error(`list users: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  return (j.users ?? []).find((u) => u.email === email) ?? null;
}

/** Create (or reuse) a QA customer with a password we know, and a referral code. */
async function ensureCustomer(email, displayName, password) {
  let user = await findUserByEmail(email);
  if (!user) {
    const r = await admin('/auth/v1/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: displayName, demo: true, care_check: true },
      }),
    });
    if (!r.ok) throw new Error(`create ${email}: ${(await r.text()).slice(0, 240)}`);
    user = await r.json();
  } else {
    // Reused between runs: make sure the password is the one we are about to
    // sign in with. This account exists for this script and nothing else.
    const r = await admin(`/auth/v1/admin/users/${user.id}`, {
      method: 'PUT',
      body: JSON.stringify({ password, email_confirm: true }),
    });
    if (!r.ok) throw new Error(`reset ${email}: ${(await r.text()).slice(0, 240)}`);
  }

  // Becoming a customer is what mints the referral code — that is the trigger
  // under test, so it is left to fire rather than being helped.
  const roles = await get(`user_roles?select=role&user_id=eq.${user.id}&role=eq.customer`);
  if (!roles.length) await post('user_roles', { user_id: user.id, role: 'customer' });

  return { id: user.id, email, password, name: displayName };
}

async function deleteUser(id) {
  const r = await admin(`/auth/v1/admin/users/${id}`, { method: 'DELETE' });
  return r.ok;
}

async function fund(adminToken, userId, target) {
  const [w] = await get(`wallets?select=balance_kobo&user_id=eq.${userId}`);
  const have = Number(w?.balance_kobo ?? 0);
  if (have >= target) return have;
  await rpcAs(adminToken, 'admin_adjust_wallet', {
    _user_id: userId,
    _amount_kobo: target - have,
    _reason: 'QA: care-check float',
  });
  return target;
}

// ---------------------------------------------------------------------------
// Walking an order
// ---------------------------------------------------------------------------

let VENDOR;
let ITEMS;
let RIDER;
let RIDE_TOK;
let VEND_TOK;

async function place(token, method = 'wallet') {
  return rpcAs(token, 'place_order', {
    _payload: {
      type: 'vendor_order',
      vendor_id: VENDOR.id,
      items: ITEMS.map((i) => ({ menu_item_id: i.id, qty: 1 })),
      dropoff: { line1: 'Behind the school', label: 'Home', lng: 6.9089, lat: 6.1823 },
      payment_method: method,
      idempotency_key: randomUUID(),
    },
  });
}

/** Vendor accepts and marks ready, the rider is offered it and accepts. */
async function toRunnerAccepted(orderId) {
  const [o] = await get(`orders?select=status&id=eq.${orderId}`);
  if (o.status === 'vendor_pending')
    await rpcAs(VEND_TOK, 'vendor_respond_to_order', { _order_id: orderId, _action: 'accept' });
  await rpcAs(VEND_TOK, 'vendor_advance_order', { _order_id: orderId, _to: 'ready_for_pickup' });

  const now = new Date().toISOString();
  await post('runner_locations', {
    user_id: RIDER.runner_id,
    location: 'SRID=4326;POINT(6.9089 6.1823)',
    heading: 210,
    speed: 0,
    accuracy: 8,
    recorded_at: now,
  });
  await patch('runner_status', `user_id=eq.${RIDER.runner_id}`, {
    status: 'online',
    last_seen_at: now,
    online_since: now,
  });
  await post('runner_offers', {
    order_id: orderId,
    runner_id: RIDER.runner_id,
    status: 'pending',
    expires_at: new Date(Date.now() + 120000).toISOString(),
    distance_meters: 500,
    attempt_number: 1,
    radius_km: 3,
  });
  const [offer] = await get(
    `runner_offers?select=id&order_id=eq.${orderId}&runner_id=eq.${RIDER.runner_id}&status=eq.pending`,
  );
  await rpcAs(RIDE_TOK, 'runner_respond_to_offer', { _offer_id: offer.id, _action: 'accept' });
}

async function toPickedUp(orderId) {
  await toRunnerAccepted(orderId);
  const [o] = await get(`orders?select=pickup_code&id=eq.${orderId}`);
  await rpcAs(RIDE_TOK, 'runner_confirm_pickup', { _order_id: orderId, _code: o.pickup_code });
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

async function deliver(orderId) {
  const path = `${RIDER.runner_id}/care-${Date.now()}.png`;
  await fetch(`${U}/storage/v1/object/runner-media/${path}`, {
    method: 'POST',
    headers: { apikey: SRV, authorization: `Bearer ${SRV}`, 'content-type': 'image/png' },
    body: PNG,
  });
  return rpcAs(RIDE_TOK, 'runner_confirm_delivery', { _order_id: orderId, _photo_path: path });
}

// ---------------------------------------------------------------------------

(async () => {
  const creds = (f) => {
    if (!existsSync(f)) throw new Error(`${f} is missing. Copy it from a checkout that has it.`);
    return JSON.parse(readFileSync(f, 'utf8'));
  };

  step(1, 'Sign everybody in');
  const adminCreds = creds('.qa/credentials.json');
  const vend = creds('.qa/vendor-credentials.json');
  const runners = creds('.qa/runner-credentials.json');
  const riderIndex = Number(process.env.QA_RIDER_INDEX || 4);
  RIDER = [runners, ...(runners.others ?? [])][riderIndex];
  if (!Number.isInteger(riderIndex) || !RIDER)
    throw new Error(`QA_RIDER_INDEX=${process.env.QA_RIDER_INDEX}: no rider login at that index`);

  const adminTok = await signIn(adminCreds.email, adminCreds.password);
  VEND_TOK = await signIn(vend.email, vend.password);
  RIDE_TOK = await signIn(RIDER.email, RIDER.password);

  const stamp = Date.now();
  const PW = 'care-check-' + stamp;
  const actor = await ensureCustomer('care-actor@customer.errand.demo', 'Nkechi Carecheck', PW);
  const other = await ensureCustomer(
    `care-referrer-${stamp}@customer.errand.demo`,
    'Uchenna Careref',
    PW,
  );
  const invitee = await ensureCustomer(
    `care-invitee-${stamp}@customer.errand.demo`,
    'Adaeze Careinv',
    PW,
  );
  const actorTok = await signIn(actor.email, PW);
  const otherTok = await signIn(other.email, PW);
  const inviteeTok = await signIn(invitee.email, PW);
  await fund(adminTok, actor.id, 8000000);
  await fund(adminTok, invitee.id, 8000000);
  console.log(`   actor ${actor.name} · referrer ${other.name} · invitee ${invitee.name}`);
  console.log(
    `   vendor ${vend.vendor_name ?? vend.email} · rider ${RIDER.name ?? RIDER.runner_name}`,
  );

  // A previous run that died halfway can leave the actor holding live orders,
  // and `orders.max_active_per_customer` would then fail this one for the wrong
  // reason. Clearing them is itself a use of the RPC under test.
  const stale = await get(
    `orders?select=id,ref,status&customer_id=eq.${actor.id}` +
      `&status=in.(created,vendor_pending,vendor_accepted,preparing,ready_for_pickup,runner_offered,runner_accepted)`,
  );
  for (const o of stale) {
    await call(actorTok, 'customer_cancel_order', { _order_id: o.id, _reason: 'other' });
  }
  if (stale.length) console.log(`   cleared ${stale.length} live order(s) left by an earlier run`);

  const open = await get('vendors?select=id,name,owner_id,status&status=eq.open&limit=30');
  VENDOR = open.find((v) => v.owner_id === vend.owner_id) ?? open[0];
  ITEMS = await get(
    `menu_items?select=id,name,price_kobo&vendor_id=eq.${VENDOR.id}&is_available=eq.true&limit=2`,
  );
  if (!ITEMS.length) throw new Error(`${VENDOR.name} has no available menu items`);

  // -------------------------------------------------------------------------
  step(2, 'Referral codes — every customer has one, and nobody else does (§5a)');

  const customers = await get('user_roles?select=user_id&role=eq.customer');
  const codes = await get('referral_codes?select=code,user_id');
  const codeBy = new Map(codes.map((c) => [c.user_id, c.code]));
  const missing = customers.filter((c) => !codeBy.has(c.user_id));
  check(
    missing.length === 0,
    'every customer has a referral code',
    `${customers.length} customers, ${codes.length} codes`,
  );

  const customerIds = new Set(customers.map((c) => c.user_id));
  const strays = codes.filter((c) => !customerIds.has(c.user_id));
  check(strays.length === 0, 'no vendor or rider holds a referral code', `${strays.length} strays`);

  const otherCode = codeBy.get(other.id);
  check(
    Boolean(otherCode),
    'a customer created a second ago already has a code',
    otherCode ?? 'none',
  );
  check(
    /^[A-Z]{1,8}\d{2,4}$/.test(otherCode ?? ''),
    'the code is the first name plus digits',
    otherCode ?? '-',
  );

  // -------------------------------------------------------------------------
  step(3, 'A customer cancels an unpaid order — no money moves (§2)');

  const unpaid = await place(actorTok, 'card');
  const [u0] = await get(`orders?select=status&id=eq.${unpaid.order_id}`);
  check(u0.status === 'created', 'a card order waits at `created`, unpaid', `status=${u0.status}`);

  await refuses(
    actorTok,
    'customer_cancel_order',
    { _order_id: unpaid.order_id, _reason: 'nonsense' },
    'bad_reason',
    'a reason that is not on the sheet is refused',
  );

  const uCancel = await rpcAs(actorTok, 'customer_cancel_order', {
    _order_id: unpaid.order_id,
    _reason: 'ordered_by_mistake',
  });
  const uMoney = await get(
    `wallet_transactions?select=id,type&related_order_id=eq.${unpaid.order_id}`,
  );
  const uIntents = await get(`payment_intents?select=status&order_id=eq.${unpaid.order_id}`);
  check(
    uCancel.status === 'cancelled_by_customer' && Number(uCancel.refund_kobo) === 0,
    'an unpaid order cancels and refunds nothing',
    `refund ${naira(uCancel.refund_kobo)}, pct ${uCancel.refund_pct}`,
  );
  check(uMoney.length === 0, 'no wallet row was written for it', `${uMoney.length} rows`);
  check(
    uIntents.length > 0 && uIntents.every((i) => i.status === 'failed'),
    'its pending payment attempt was expired',
    uIntents.map((i) => i.status).join(',') || 'none',
  );

  // -------------------------------------------------------------------------
  step(
    4,
    'A customer cancels a paid order before the stall accepts — everything back, no ledger row (§1, §2, fix-first F4, cancel split)',
  );

  const paid = await place(actorTok, 'wallet');
  // Cancel-split build: the drawer reads `customer_cancel_preview`, and the
  // cancel must pay exactly what it quoted.
  const pPreview = await rpcAs(actorTok, 'customer_cancel_preview', { _order_id: paid.order_id });
  const pCancel = await rpcAs(actorTok, 'customer_cancel_order', {
    _order_id: paid.order_id,
    _reason: 'changed_mind',
  });
  // Cancel-split build: before the stall has accepted (vendor_pending), the
  // brief's first row — everything paid comes back and nobody is paid. Before
  // this build the same number came from total × refund_pct (100 here); it is
  // now "everything paid", and the stall and rider shares must be zero.
  const expectPct = 100; // vendor_pending, from cancellation.refund_pct
  check(
    pCancel.refund_pct === expectPct &&
      Number(pCancel.refund_kobo) === Number(paid.total_kobo) &&
      Number(pCancel.vendor_kobo) === 0 &&
      Number(pCancel.runner_kobo) === 0 &&
      Number(pCancel.platform_kobo) === 0 &&
      pCancel.previous_status === 'vendor_pending',
    'a paid order cancelled before the stall accepts refunds everything and pays nobody',
    `${pCancel.previous_status} → ${naira(pCancel.refund_kobo)} of ${naira(paid.total_kobo)}, rule ${pCancel.rule}`,
  );
  check(
    pPreview.allowed === true && Number(pPreview.refund_kobo) === Number(pCancel.refund_kobo),
    'and the preview quoted exactly that before the tap',
    `preview ${naira(pPreview.refund_kobo)}`,
  );

  const pWallet = await get(
    `wallet_transactions?select=id,type,direction,amount_kobo,wallet_id&related_order_id=eq.${paid.order_id}&type=eq.refund`,
  );
  const pLedger = await get(
    `platform_ledger?select=source,signed_kobo&related_order_id=eq.${paid.order_id}&source=eq.refund`,
  );
  const pEvents = await get(`order_events?select=id&order_id=eq.${paid.order_id}&type=eq.refunded`);
  check(
    pWallet.length === 1 &&
      pWallet[0].direction === '+' &&
      pWallet[0].wallet_id === actor.id &&
      Number(pWallet[0].amount_kobo) === Number(pCancel.refund_kobo),
    'one refund row, on the customer’s own wallet',
    pWallet.map((w) => `${w.type}${w.direction}${naira(w.amount_kobo)}`).join(' ') || 'none',
  );
  // Fix-first F4 (20260915000020) changed this expectation. A cancelled order
  // never earned margin -- commission and the service fee are recorded at
  // delivery and only at delivery -- so its refund is a wallet row and NOT a
  // negative platform_ledger row. Before F4 this asserted exactly one ledger row,
  // and 130 of those rows were wrong.
  check(
    pLedger.length === 0,
    'no platform_ledger row: a cancelled order earned no margin to give back',
    pLedger.map((l) => `${l.source} ${naira(l.signed_kobo)}`).join(' ') || 'none',
  );
  check(pEvents.length === 1, 'one `refunded` event on the timeline', `${pEvents.length}`);

  await refuses(
    actorTok,
    'customer_cancel_order',
    { _order_id: paid.order_id, _reason: 'changed_mind' },
    'order_not_cancellable',
    'cancelling it twice is refused',
  );
  const pWallet2 = await get(
    `wallet_transactions?select=id&related_order_id=eq.${paid.order_id}&type=eq.refund`,
  );
  check(pWallet2.length === 1, 'and wrote no second refund', `${pWallet2.length} refund rows`);

  // Fix-second R3 (20260916000010). This probe used to issue its 1,000 kobo on the
  // UNPAID order, and every run left a refund of money Errand never received (19
  // such rows by 2026-09-16). A refund can no longer exceed what was paid through
  // Errand, so the unpaid order is refused outright, as the admin, through REST.
  await refuses(
    adminTok,
    'admin_issue_refund',
    {
      _order_id: unpaid.order_id,
      _amount_kobo: 1000,
      _reason: 'QA: care-check seam idempotency',
    },
    'order_not_paid',
    'an admin refund on the unpaid order is refused: nothing was paid through Errand',
  );
  const unpaidW = await get(
    `wallet_transactions?select=id&related_order_id=eq.${unpaid.order_id}&type=eq.refund`,
  );
  check(unpaidW.length === 0, 'and no refund row was written for it', `${unpaidW.length} rows`);

  // The seam's own idempotency moves onto a paid order that is still live, so it
  // has something left to refund.
  const probe = await place(actorTok, 'wallet');
  await rpcAs(adminTok, 'admin_issue_refund', {
    _order_id: probe.order_id,
    _amount_kobo: 1000,
    _reason: 'QA: care-check seam idempotency',
  });
  await rpcAs(adminTok, 'admin_issue_refund', {
    _order_id: probe.order_id,
    _amount_kobo: 1000,
    _reason: 'QA: care-check seam idempotency',
  });
  const twiceW = await get(
    `wallet_transactions?select=id&related_order_id=eq.${probe.order_id}&type=eq.refund`,
  );
  const twiceL = await get(
    `platform_ledger?select=id&related_order_id=eq.${probe.order_id}&source=eq.refund`,
  );
  // F4: the order has not delivered and earned nothing, so the one refund has no
  // ledger row.
  check(
    twiceW.length === 1 && twiceL.length === 0,
    'the same refund issued twice on a paid order writes once, and no ledger row before delivery',
    `${twiceW.length} wallet row(s), ${twiceL.length} ledger row(s)`,
  );
  await refuses(
    adminTok,
    'admin_issue_refund',
    {
      _order_id: probe.order_id,
      _amount_kobo: Number(probe.total_kobo),
      _reason: 'QA: care-check past what was paid',
    },
    'Refund exceeds the remaining refundable amount',
    'a refund past what is left of the payment is refused',
  );

  // Tidy it away as the customer. At vendor_pending everything paid comes back;
  // R3 and the cancel split both take an earlier refund off the customer's
  // refund first, so the customer is made whole exactly once.
  const probeCancel = await rpcAs(actorTok, 'customer_cancel_order', {
    _order_id: probe.order_id,
    _reason: 'changed_mind',
  });
  const probeW = await get(
    `wallet_transactions?select=amount_kobo&related_order_id=eq.${probe.order_id}&type=eq.refund`,
  );
  const probeBack = probeW.reduce((s, w) => s + Number(w.amount_kobo), 0);
  check(
    Number(probeCancel.refund_kobo) === Number(probe.total_kobo) - 1000 &&
      probeBack === Number(probe.total_kobo),
    'cancelling it refunds only what is left, and the customer gets back exactly what they paid',
    `cancel ${naira(probeCancel.refund_kobo)} + earlier ₦10.00 = ${naira(probeBack)} of ${naira(probe.total_kobo)}`,
  );

  // -------------------------------------------------------------------------
  step(5, 'A vendor turns down an order it had already accepted (§3)');

  const rejected = await place(actorTok, 'wallet');
  await rpcAs(VEND_TOK, 'vendor_respond_to_order', {
    _order_id: rejected.order_id,
    _action: 'accept',
  });

  await refuses(
    actorTok,
    'vendor_reject_order',
    { _order_id: rejected.order_id, _reason: 'out_of_stock' },
    'forbidden',
    'a stranger cannot reject somebody else’s order',
  );

  const vReject = await rpcAs(VEND_TOK, 'vendor_reject_order', {
    _order_id: rejected.order_id,
    _reason: 'out_of_stock',
  });
  const vLedger = await get(
    `platform_ledger?select=signed_kobo&related_order_id=eq.${rejected.order_id}&source=eq.refund`,
  );
  check(
    vReject.status === 'cancelled_by_vendor' &&
      Number(vReject.refund_kobo) === Number(rejected.total_kobo),
    'the vendor rejects it and the customer is made whole',
    `${vReject.previous_status} → ${naira(vReject.refund_kobo)} of ${naira(rejected.total_kobo)}`,
  );
  // F4: a rejected order never delivered and earned no margin. Before F4 this
  // expected the whole refund as a negative platform_ledger row.
  check(
    vLedger.length === 0,
    'no platform_ledger row: a rejected order earned no margin to give back',
    vLedger.map((l) => naira(l.signed_kobo)).join(' ') || 'none',
  );

  // Contract §7: read AS THE VENDOR. `vendor_orders_queue` is a security_invoker
  // view scoped to the owner, so the service role — which has no auth.uid() —
  // sees no rows at all and would report a false absence for any order.
  //
  // §7 says the queue "already excludes cancelled statuses". It does not: its
  // only filter is `status <> 'created'`, and a cancelled order comes back with
  // `stage = 'cancelled'` — which is one of the seven tabs the vendor app
  // groups by, so the view is right and the sentence is wrong. What matters,
  // and what this checks, is that the order leaves the live stages.
  const vQueue = await fetch(
    `${U}/rest/v1/vendor_orders_queue?select=id,stage&id=eq.${rejected.order_id}`,
    { headers: { apikey: ANON, authorization: `Bearer ${VEND_TOK}` } },
  ).then((r) => r.json());
  check(
    Array.isArray(vQueue) && vQueue.length === 1 && vQueue[0].stage === 'cancelled',
    'and the vendor’s queue moves it out of the live tabs',
    Array.isArray(vQueue) ? (vQueue[0] ? `stage=${vQueue[0].stage}` : 'absent') : 'unreadable',
  );

  // -------------------------------------------------------------------------
  step(6, 'Cancelling after a rider has taken it lets the rider go (§2)');

  const held = await place(actorTok, 'wallet');
  await toRunnerAccepted(held.order_id);
  const [rsBefore] = await get(`runner_status?select=status&user_id=eq.${RIDER.runner_id}`);
  check(
    rsBefore.status === 'on_delivery',
    'the rider is on the delivery',
    `status=${rsBefore.status}`,
  );

  const [hOrder] = await get(
    `orders?select=subtotal_kobo,delivery_fee_kobo,service_fee_kobo,runner_fee_kobo,tip_kobo,total_kobo&id=eq.${held.order_id}`,
  );
  const hBefore = {
    stall: Number(
      (await get(`wallets?select=balance_kobo&user_id=eq.${VENDOR.owner_id}`))[0]?.balance_kobo ??
        0,
    ),
    rider: Number(
      (await get(`wallets?select=balance_kobo&user_id=eq.${RIDER.runner_id}`))[0]?.balance_kobo ??
        0,
    ),
  };
  const hCancel = await rpcAs(actorTok, 'customer_cancel_order', {
    _order_id: held.order_id,
    _reason: 'too_slow',
  });
  check(
    hCancel.previous_status === 'runner_accepted' && hCancel.refund_pct === 20,
    'a rider-accepted order prices as ready_for_pickup',
    `${hCancel.previous_status} → ${hCancel.refund_pct}% of the food`,
  );

  // Cancel-split build. This used to refund 20% of the TOTAL and keep the rest
  // for Errand. Now (the brief's third row): the customer gets 20% of the food
  // back, the stall is paid the other 80% of the food, the rider their trip fee
  // (never more than the delivery fee), and Errand keeps the service fee and
  // whatever of the delivery fee the rider was not paid. No commission on either.
  const S = Number(hOrder.subtotal_kobo);
  const D = Number(hOrder.delivery_fee_kobo);
  const F = Number(hOrder.service_fee_kobo);
  const R = Math.min(Number(hOrder.runner_fee_kobo), D);
  const foodBack = Math.round((S * 20) / 100);
  const hRows = await get(
    `wallet_transactions?select=type,direction,amount_kobo,wallet_id,idempotency_key&related_order_id=eq.${held.order_id}`,
  );
  const hLedger = await get(
    `platform_ledger?select=source,signed_kobo&related_order_id=eq.${held.order_id}`,
  );
  const keyed = (k) =>
    hRows
      .filter((x) => x.idempotency_key === `${k}:${held.order_id}`)
      .reduce((s, x) => s + Number(x.amount_kobo), 0);
  check(
    Number(hCancel.refund_kobo) === foodBack + Number(hOrder.tip_kobo) &&
      keyed('cancel-vendor') === S - foodBack &&
      keyed('cancel-runner') === R &&
      hLedger.length === 1 &&
      hLedger[0].source === 'cancellation_retained' &&
      Number(hLedger[0].signed_kobo) === F + D - R,
    'the customer gets 20% of the food back, the stall the rest of the food, the rider the trip, Errand F + (D − R)',
    `refund ${naira(hCancel.refund_kobo)}, stall ${naira(keyed('cancel-vendor'))}, rider ${naira(keyed('cancel-runner'))}, Errand ${hLedger.map((l) => `${l.source} ${naira(l.signed_kobo)}`).join(', ')}`,
  );
  const hAfter = {
    stall: Number(
      (await get(`wallets?select=balance_kobo&user_id=eq.${VENDOR.owner_id}`))[0]?.balance_kobo ??
        0,
    ),
    rider: Number(
      (await get(`wallets?select=balance_kobo&user_id=eq.${RIDER.runner_id}`))[0]?.balance_kobo ??
        0,
    ),
  };
  check(
    hAfter.stall - hBefore.stall >= S - foodBack && hAfter.rider - hBefore.rider === R,
    'and the stall’s and the rider’s wallets went up by their shares',
    `stall +${hAfter.stall - hBefore.stall}, rider +${hAfter.rider - hBefore.rider}`,
  );
  const hSettle = await fetch(`${U}/rest/v1/rpc/order_settlement_check`, {
    method: 'POST',
    headers: svc,
    body: JSON.stringify({ _order_id: held.order_id }),
  }).then((r) => r.json());
  check(
    hSettle?.balanced === true && hSettle?.basis === 'paid',
    'the cancelled order balances: paid = refunded + kept + stall + rider',
    `drift ${hSettle?.drift_kobo}`,
  );

  const [rsAfter] = await get(`runner_status?select=status&user_id=eq.${RIDER.runner_id}`);
  check(rsAfter.status === 'online', 'the rider is back online', `status=${rsAfter.status}`);

  const hOffers = await get(`runner_offers?select=status&order_id=eq.${held.order_id}`);
  check(
    hOffers.every((o) => o.status !== 'pending'),
    'no offer is left pending on it',
    hOffers.map((o) => o.status).join(',') || 'none',
  );

  // Read AS THE RIDER, for the same reason the vendor queue is read as the
  // vendor: this view answers about whoever is asking.
  const active = await fetch(`${U}/rest/v1/runner_active_delivery?select=order_id,ref`, {
    headers: { apikey: ANON, authorization: `Bearer ${RIDE_TOK}` },
  }).then((r) => r.json());
  check(
    Array.isArray(active) && !active.some((a) => a.order_id === held.order_id),
    'the cancelled order is gone from the rider’s active delivery',
    Array.isArray(active) ? `${active.length} active` : 'unreadable',
  );

  const told = await get(
    `notification_log?select=template_key,payload&related_order_id=eq.${held.order_id}&user_id=eq.${RIDER.runner_id}&channel=eq.in_app`,
  );
  const toldCancel = told.find((n) => n.template_key === 'order_cancelled');
  // Cancel-split build: the rider is told what they were paid for the trip.
  check(
    Boolean(toldCancel) &&
      String(toldCancel.payload?.body ?? '').includes(`${naira(R)} for the trip`),
    'and the rider was told, with what they were paid for the trip',
    toldCancel
      ? `"${toldCancel.payload?.body}"`
      : told.map((n) => n.template_key).join(',') || 'nothing',
  );

  // -------------------------------------------------------------------------
  step(7, 'Once the rider has collected it, nobody can cancel it (§2, §3)');

  const live = await place(actorTok, 'wallet');
  await refuses(
    inviteeTok,
    'customer_cancel_order',
    { _order_id: live.order_id, _reason: 'changed_mind' },
    'not_your_order',
    'another customer cannot cancel it',
  );

  await toPickedUp(live.order_id);
  const [k0] = await get(`orders?select=status&id=eq.${live.order_id}`);
  // `runner_confirm_pickup` moves straight to `en_route`; `picked_up` is the
  // instant in between. Both mean the same thing to a customer and the contract
  // names both, so either is the state this check is looking for.
  check(
    k0.status === 'picked_up' || k0.status === 'en_route',
    'the rider has collected it',
    `status=${k0.status}`,
  );

  const cRef = await refuses(
    actorTok,
    'customer_cancel_order',
    { _order_id: live.order_id, _reason: 'too_slow' },
    'order_not_cancellable',
    'the customer is refused, and told what to do instead',
  );
  check(
    String(cRef.body?.hint ?? '').includes('dispute'),
    'the refusal points at a dispute rather than just saying no',
    String(cRef.body?.hint ?? '').slice(0, 60),
  );
  await refuses(
    VEND_TOK,
    'vendor_reject_order',
    { _order_id: live.order_id, _reason: 'too_busy' },
    'order_not_rejectable',
    'the vendor is refused too',
  );
  await refuses(
    actorTok,
    'customer_dispute_order',
    { _order_id: live.order_id, _reason: 'damaged', _details: 'It has not arrived yet at all.' },
    'not_delivered',
    'and it cannot be disputed before it arrives',
  );

  const delivered = await deliver(live.order_id);
  check(delivered.status === 'delivered', 'the rider delivers it', `ref ${delivered.ref}`);

  // -------------------------------------------------------------------------
  step(8, 'A customer disputes a delivered order (§4)');

  await refuses(
    actorTok,
    'customer_dispute_order',
    { _order_id: live.order_id, _reason: 'damaged', _details: 'too short' },
    'details_too_short',
    'ten characters at least',
  );
  await refuses(
    actorTok,
    'customer_dispute_order',
    {
      _order_id: live.order_id,
      _reason: 'damaged',
      _details: 'The soup was cold when it got here.',
      _photo_path: `disputes/${paid.order_id}/x.jpg`,
    },
    'bad_photo_path',
    'a photo filed under another order is refused',
  );

  // The window, seen closing. `delivered_at` is aged by 49 hours and put back,
  // which is the only part of this script that writes state a real actor could
  // not — and it writes it to one column of one order this script created.
  const [before] = await get(`orders?select=delivered_at&id=eq.${live.order_id}`);
  await patch('orders', `id=eq.${live.order_id}`, {
    delivered_at: new Date(Date.now() - 49 * 3600 * 1000).toISOString(),
  });
  await refuses(
    actorTok,
    'customer_dispute_order',
    {
      _order_id: live.order_id,
      _reason: 'wrong_items',
      _details: 'This is two days late to complain, and it says so.',
    },
    'dispute_window_closed',
    'a 49-hour-old delivery is outside the 48-hour window',
  );
  await patch('orders', `id=eq.${live.order_id}`, { delivered_at: before.delivered_at });

  // The storage policy, as two real customers.
  const photoPath = `disputes/${live.order_id}/${randomUUID()}.jpg`;
  const mine = await fetch(`${U}/storage/v1/object/order-media/${photoPath}`, {
    method: 'POST',
    headers: { apikey: ANON, authorization: `Bearer ${actorTok}`, 'content-type': 'image/jpeg' },
    body: PNG,
  });
  check(mine.ok, 'the order’s customer may upload a dispute photo', `HTTP ${mine.status}`);
  const theirs = await fetch(
    `${U}/storage/v1/object/order-media/disputes/${live.order_id}/${randomUUID()}.jpg`,
    {
      method: 'POST',
      headers: {
        apikey: ANON,
        authorization: `Bearer ${inviteeTok}`,
        'content-type': 'image/jpeg',
      },
      body: PNG,
    },
  );
  check(!theirs.ok, 'another customer may not upload into that folder', `HTTP ${theirs.status}`);

  const dispute = await rpcAs(actorTok, 'customer_dispute_order', {
    _order_id: live.order_id,
    _reason: 'missing_items',
    _details: 'The pepper soup was missing from the bag when the rider handed it over.',
    _photo_path: photoPath,
  });
  check(dispute.status === 'disputed', 'the order is disputed', `ref ${dispute.ref}`);

  const dEvent = await get(
    `order_events?select=payload&order_id=eq.${live.order_id}&type=eq.disputed`,
  );
  check(
    dEvent.length === 1 && dEvent[0].payload?.opened_by === 'customer',
    'one `disputed` event, opened by the customer, carrying the photo',
    dEvent[0]?.payload?.photo_path ? 'photo attached' : 'no photo',
  );

  const queue = await fetch(
    `${U}/rest/v1/admin_orders?select=id,ref,status&status=eq.disputed&id=eq.${live.order_id}`,
    { headers: { apikey: ANON, authorization: `Bearer ${adminTok}` } },
  ).then((r) => r.json());
  check(
    Array.isArray(queue) && queue.length === 1,
    'it is in the admin dispute queue',
    Array.isArray(queue) ? `${queue.length} row(s)` : 'unreadable',
  );

  await refuses(
    actorTok,
    'customer_dispute_order',
    {
      _order_id: live.order_id,
      _reason: 'missing_items',
      _details: 'Trying to raise the very same problem a second time.',
    },
    'already_disputed',
    'a second dispute on the same order is refused',
  );

  const dMoney = await get(
    `wallet_transactions?select=id&related_order_id=eq.${live.order_id}&type=eq.refund`,
  );
  check(dMoney.length === 0, 'a dispute moves no money', `${dMoney.length} refund rows`);

  // -------------------------------------------------------------------------
  step(9, 'Entering a friend’s code (§5b)');

  await refuses(
    inviteeTok,
    'customer_apply_referral_code',
    { _code: 'NOSUCHCODE99' },
    'code_not_found',
    'a code nobody owns is refused',
  );
  await refuses(
    inviteeTok,
    'customer_apply_referral_code',
    { _code: codeBy.get(invitee.id) },
    'own_code',
    'your own code is refused',
  );
  await refuses(
    actorTok,
    'customer_apply_referral_code',
    { _code: otherCode },
    'not_a_new_customer',
    'somebody who has already ordered is refused',
  );

  const applied = await rpcAs(inviteeTok, 'customer_apply_referral_code', {
    _code: otherCode.toLowerCase() + '  ',
  });
  check(
    applied.referrer_name === other.name && Number(applied.min_order_kobo) > 0,
    'a new customer applies the code, trimmed and case-insensitive',
    `${applied.referrer_name}, min ${naira(applied.min_order_kobo)}, ` +
      `${naira(applied.reward_invitee_kobo)} / ${naira(applied.reward_referrer_kobo)}`,
  );
  const [pending] = await get(
    `referrals?select=id,status,code_used,referrer_id,invitee_first_order_id&invitee_id=eq.${invitee.id}`,
  );
  check(
    pending?.status === 'pending' &&
      pending.referrer_id === other.id &&
      pending.invitee_first_order_id === null,
    'a pending referral row, waiting for the first order',
    `${pending?.code_used} · ${pending?.status}`,
  );

  await refuses(
    inviteeTok,
    'customer_apply_referral_code',
    { _code: otherCode },
    'already_referred',
    'a second code is refused',
  );

  // -------------------------------------------------------------------------
  step(10, 'The first order lands, and both wallets move (§5c)');

  const r1 = await place(inviteeTok, 'wallet');
  await toPickedUp(r1.order_id);
  await deliver(r1.order_id);

  const credits = await get(
    `wallet_transactions?select=wallet_id,type,direction,amount_kobo,related_order_id,related_referral_id&related_referral_id=eq.${pending.id}`,
  );
  const toReferrer = credits.find((c) => c.wallet_id === other.id);
  const toInvitee = credits.find((c) => c.wallet_id === invitee.id);
  check(
    credits.length === 2 &&
      toReferrer &&
      toInvitee &&
      credits.every((c) => c.type === 'referral_credit' && c.direction === '+'),
    'both sides are credited, as referral_credit',
    credits
      .map((c) => `${c.wallet_id === other.id ? 'referrer' : 'invitee'} ${naira(c.amount_kobo)}`)
      .join(' · ') || 'none',
  );
  check(
    credits.every((c) => c.related_order_id === null),
    'neither credit is attached to the order',
    credits.map((c) => String(c.related_order_id)).join(',') || '-',
  );

  const refLedger = await get(
    `platform_ledger?select=signed_kobo,related_order_id,related_user_id&source=eq.referral&related_user_id=in.(${other.id},${invitee.id})`,
  );
  check(
    refLedger.length === 2 &&
      refLedger.every((l) => Number(l.signed_kobo) < 0 && l.related_order_id === null),
    'two negative `referral` rows on the platform ledger, off the order',
    refLedger.map((l) => naira(l.signed_kobo)).join(' ') || 'none',
  );

  const [credited] = await get(
    `referrals?select=status,rewarded_at,invitee_first_order_id&id=eq.${pending.id}`,
  );
  check(
    credited.status === 'credited' &&
      credited.invitee_first_order_id === r1.order_id &&
      credited.rewarded_at !== null,
    'the referral is credited and knows which order did it',
    `${credited.status} · ${r1.ref}`,
  );

  const settle = await fetch(`${U}/rest/v1/rpc/order_settlement_check`, {
    method: 'POST',
    headers: svc,
    body: JSON.stringify({ _order_id: r1.order_id }),
  }).then((r) => r.json());
  check(
    settle && settle.balanced === true,
    'and the order still balances, with the bonus invisible to it',
    `drift ${settle?.drift_kobo} kobo, refunded ${settle?.refunded_kobo}`,
  );

  const r2 = await place(inviteeTok, 'wallet');
  await toPickedUp(r2.order_id);
  await deliver(r2.order_id);
  const creditsAfter = await get(
    `wallet_transactions?select=id&related_referral_id=eq.${pending.id}`,
  );
  check(
    creditsAfter.length === 2,
    'a second delivered order pays the referral nothing more',
    `${creditsAfter.length} credit rows, still`,
  );

  // -------------------------------------------------------------------------
  step(11, 'The settings, and the doors that must stay shut (§6)');

  const settings = await get(
    'admin_settings?select=key,value,is_public&key=in.(disputes.window_hours,cancellation.refund_pct)',
  );
  const win = settings.find((s) => s.key === 'disputes.window_hours');
  check(
    win && Number(win.value) > 0 && win.is_public === true,
    'disputes.window_hours is a public number',
    `${win?.value} hours`,
  );
  const pct = settings.find((s) => s.key === 'cancellation.refund_pct')?.value ?? {};
  // Admin-control K4 (20260918000012): runner_offered, runner_accepted and
  // en_route have their own rows now, and the split reads them directly.
  const needed = [
    'created',
    'vendor_pending',
    'vendor_accepted',
    'preparing',
    'ready_for_pickup',
    'runner_offered',
    'runner_accepted',
    'en_route',
  ];
  check(
    needed.every((k) => pct[k] !== undefined),
    'cancellation.refund_pct covers every cancellable stage',
    needed.map((k) => `${k}=${pct[k]}`).join(' '),
  );

  for (const fn of [
    'admin__refund_to_wallet',
    'settle__referral',
    'referral__mint_code',
    'order__cancel_release',
    'order__expire_pending_intents',
    // Cancel-split build: the split and the share writer are internal.
    'order__cancel_split',
    'order__cancel_pay_shares',
  ]) {
    const r = await call(actorTok, fn, {});
    check(
      !r.ok && (r.status === 404 || r.status === 403 || r.status === 401),
      `${fn} is out of a signed-in customer’s reach`,
      `HTTP ${r.status}`,
    );
  }

  // -------------------------------------------------------------------------
  step(12, 'Tidy up');

  // The photo, and the referrer — who never ordered, so they can go. Every
  // care-check referrer from an earlier run goes with them.
  await fetch(`${U}/storage/v1/object/order-media/${photoPath}`, {
    method: 'DELETE',
    headers: svc,
  });
  const all = await admin('/auth/v1/admin/users?page=1&per_page=200').then((r) => r.json());
  let gone = 0;
  for (const u of all.users ?? []) {
    if (!/^care-referrer-\d+@customer\.errand\.demo$/.test(u.email ?? '')) continue;
    if ((await deleteUser(u.id)) === true) gone++;
  }
  check(gone >= 1, 'the throwaway referrer is deleted', `${gone} removed`);

  const leftLive = await get(
    `orders?select=id&customer_id=in.(${actor.id},${invitee.id})` +
      `&status=in.(created,vendor_pending,vendor_accepted,preparing,ready_for_pickup,runner_offered,runner_accepted,picked_up,en_route)`,
  );
  check(leftLive.length === 0, 'no live order is left behind', `${leftLive.length}`);

  console.log(
    `\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'} — care build`,
  );
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error('\nHALTED:', e.message);
  process.exit(1);
});
