#!/usr/bin/env node
/**
 * Cancel-split build, Split-Apps — real orders for the browser proofs.
 *
 *   QA_RIDER_INDEX=4 node scripts/qa/split-apps-live.mjs stage    # three live orders
 *   QA_RIDER_INDEX=4 node scripts/qa/split-apps-live.mjs finish   # deliver the bought errand
 *
 * `stage` places three orders as a real customer through PostgREST and walks them
 * with the stall owner's and the rider's own JWTs, the way `cancel-split.mjs`
 * (Split-DB) does, and writes their refs to `.qa/split-apps/live.json`:
 *
 *   pending  a stall order left at vendor_pending   (the drawer: everything back)
 *   prep     a stall order the stall moved to preparing (the drawer: refund + stall share)
 *   bought   a custom errand the rider accepted and recorded a spend on
 *            (the drawer and the admin dialog: errand_already_bought)
 *
 * The first two are then cancelled IN THE BROWSER by `split-apps.mjs confirm`, so
 * what the drawer said is compared with what the tap wrote. `finish` delivers the
 * third (the rider collects with the pickup code and confirms with a photo), the
 * only way such an errand can end.
 *
 * WHO PLAYS
 *   customer  split-apps@customer.errand.demo, created on the first run (demo: true),
 *             this agent's own; sessions come from magic links, so no password is
 *             ever shared or rotated. Funded by the QA admin (admin_adjust_wallet).
 *   stall     .qa/vendor-credentials.json (Chef Obinna's Grill)
 *   rider     .qa/runner-credentials.json at QA_RIDER_INDEX (default 4, Kingsley Agu)
 *   admin     .qa/credentials.json
 *
 * The service role reads state, creates the customer, puts the rider online at the
 * pickup and writes the rider's offer (what dispatch-order would do), and uploads the
 * receipt and proof photos. Leaves real orders behind: settled money is not unwound.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const cmd = process.argv[2];
if (!['stage', 'finish'].includes(cmd)) {
  console.error('usage: split-apps-live.mjs <stage|finish>');
  process.exit(1);
}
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
const LIVE = join(root, '.qa/split-apps/live.json');
mkdirSync(dirname(LIVE), { recursive: true });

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
async function rpcAs(token, fn, args) {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(args ?? {}),
  });
  const text = await r.text();
  const body = text ? JSON.parse(text) : null;
  if (!r.ok) throw new Error(`${fn} -> ${r.status} ${JSON.stringify(body).slice(0, 240)}`);
  return body;
}
/** A session for a demo user from a magic link: no password is set or read. */
async function magicToken(email) {
  const link = await (
    await fetch(`${U}/auth/v1/admin/generate_link`, {
      method: 'POST',
      headers: svc,
      body: JSON.stringify({ type: 'magiclink', email }),
    })
  ).json();
  const s = await (
    await fetch(`${U}/auth/v1/verify`, {
      method: 'POST',
      headers: { apikey: ANON, 'content-type': 'application/json' },
      body: JSON.stringify({
        type: 'magiclink',
        token_hash: link.hashed_token ?? link.properties?.hashed_token,
      }),
    })
  ).json();
  if (!s.access_token)
    throw new Error(`magic link for ${email}: ${JSON.stringify(s).slice(0, 160)}`);
  return s.access_token;
}

const adminCreds = JSON.parse(readFileSync(join(root, '.qa/credentials.json'), 'utf8'));
const vend = JSON.parse(readFileSync(join(root, '.qa/vendor-credentials.json'), 'utf8'));
const runners = JSON.parse(readFileSync(join(root, '.qa/runner-credentials.json'), 'utf8'));
const riderIndex = Number(process.env.QA_RIDER_INDEX || 4);
const rider = [runners, ...(runners.others ?? [])][riderIndex];
if (!rider) throw new Error(`QA_RIDER_INDEX=${riderIndex}: no rider login`);
const rideTok = await signIn(rider.email, rider.password);

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
async function upload(name) {
  const path = `${rider.runner_id}/${name}-${Date.now()}.png`;
  const r = await fetch(`${U}/storage/v1/object/runner-media/${path}`, {
    method: 'POST',
    headers: {
      apikey: SRV,
      authorization: `Bearer ${SRV}`,
      'content-type': 'image/png',
      'x-upsert': 'true',
    },
    body: png,
  });
  if (!r.ok) throw new Error(`upload ${path}: ${(await r.text()).slice(0, 160)}`);
  return path;
}

if (cmd === 'finish') {
  const live = JSON.parse(readFileSync(LIVE, 'utf8'));
  const [o] = await get(`orders?select=id,ref,status,pickup_code&ref=eq.${live.bought}`);
  if (o.status === 'runner_accepted')
    await rpcAs(rideTok, 'runner_confirm_pickup', { _order_id: o.id, _code: o.pickup_code });
  const [o2] = await get(`orders?select=status&id=eq.${o.id}`);
  if (o2.status !== 'delivered')
    await rpcAs(rideTok, 'runner_confirm_delivery', {
      _order_id: o.id,
      _photo_path: await upload('split-apps-delivered'),
    });
  const r = await fetch(`${U}/rest/v1/rpc/order_settlement_check`, {
    method: 'POST',
    headers: svc,
    body: JSON.stringify({ _order_id: o.id }),
  });
  const c = await r.json();
  console.log(
    `${o.ref}: ${(await get(`orders?select=status&id=eq.${o.id}`))[0].status}; balanced ${c.balanced}, reimbursed ${c.errand_reimbursed_kobo}, drift ${c.drift_kobo}`,
  );
  process.exit(c.balanced === true ? 0 : 1);
}

// ---- stage -------------------------------------------------------------------
const adminTok = await signIn(adminCreds.email, adminCreds.password);
const vendTok = await signIn(vend.email, vend.password);

const email = 'split-apps@customer.errand.demo';
const list = await (
  await fetch(`${U}/auth/v1/admin/users?page=1&per_page=1000`, { headers: svc })
).json();
let user = (list.users ?? []).find((u) => u.email === email);
if (!user) {
  const r = await fetch(`${U}/auth/v1/admin/users`, {
    method: 'POST',
    headers: svc,
    body: JSON.stringify({
      email,
      password: randomUUID(),
      email_confirm: true,
      user_metadata: { display_name: 'Adanna Splitapps', demo: true, split_apps: true },
    }),
  });
  if (!r.ok) throw new Error(`create ${email}: ${(await r.text()).slice(0, 200)}`);
  user = await r.json();
}
if (!(await get(`user_roles?select=role&user_id=eq.${user.id}&role=eq.customer`)).length)
  await post('user_roles', { user_id: user.id, role: 'customer' });
const custTok = await magicToken(email);

// Leftovers from a run that died halfway (never the bought errand: it cannot be cancelled).
const stale = await get(
  `orders?select=id,ref,status,type&customer_id=eq.${user.id}&status=in.(created,vendor_pending,vendor_accepted,preparing,ready_for_pickup,runner_offered,runner_accepted)`,
);
for (const o of stale) {
  try {
    await rpcAs(custTok, 'customer_cancel_order', { _order_id: o.id, _reason: 'other' });
    console.log(`cancelled leftover ${o.ref}`);
  } catch (e) {
    console.log(`left ${o.ref} (${o.status}): ${e.message.slice(0, 80)}`);
  }
}

const [bal] = await get(`wallets?select=balance_kobo&user_id=eq.${user.id}`);
if ((bal?.balance_kobo ?? 0) < 6_000_000)
  await rpcAs(adminTok, 'admin_adjust_wallet', {
    _user_id: user.id,
    _amount_kobo: 8_000_000 - (bal?.balance_kobo ?? 0),
    _reason: 'QA: split-apps browser proofs float',
  });

const [vendor] = await get(`vendors?select=id,name,status&owner_id=eq.${vend.owner_id}`);
if (vendor?.status !== 'open') throw new Error(`${vend.vendor_name} is not open`);
const items = await get(
  `menu_items?select=id&vendor_id=eq.${vendor.id}&is_available=eq.true&order=price_kobo.desc&limit=2`,
);
const dropoff = { line1: 'By the church gate', label: 'Home', lng: 6.9089, lat: 6.1823 };
const placeStall = () =>
  rpcAs(custTok, 'place_order', {
    _payload: {
      type: 'vendor_order',
      vendor_id: vendor.id,
      items: items.map((i) => ({ menu_item_id: i.id, qty: 1 })),
      dropoff,
      payment_method: 'wallet',
      idempotency_key: randomUUID(),
    },
  });

const pending = await placeStall();
const prep = await placeStall();
await rpcAs(vendTok, 'vendor_respond_to_order', { _order_id: prep.order_id, _action: 'accept' });
await rpcAs(vendTok, 'vendor_advance_order', { _order_id: prep.order_id, _to: 'preparing' });

const errand = await rpcAs(custTok, 'place_order', {
  _payload: {
    type: 'custom_errand',
    errand: {
      description: 'QA split-apps: buy two tins of Milo at the market and bring them to the gate.',
      budget_kobo: 400000,
    },
    dropoff,
    payment_method: 'wallet',
    idempotency_key: randomUUID(),
  },
});
const [eo] = await get(`orders?select=pickup_location,status&id=eq.${errand.order_id}`);
const now = new Date().toISOString();
await post('runner_locations', {
  user_id: rider.runner_id,
  location: eo.pickup_location ?? 'SRID=4326;POINT(6.9089 6.1823)',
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
  order_id: errand.order_id,
  runner_id: rider.runner_id,
  status: 'pending',
  expires_at: new Date(Date.now() + 120000).toISOString(),
  distance_meters: 500,
  attempt_number: 1,
  radius_km: 3,
});
const [offer] = await get(
  `runner_offers?select=id&order_id=eq.${errand.order_id}&runner_id=eq.${rider.runner_id}&status=eq.pending`,
);
await rpcAs(rideTok, 'runner_respond_to_offer', { _offer_id: offer.id, _action: 'accept' });
await rpcAs(rideTok, 'runner_record_errand_spend', {
  _order_id: errand.order_id,
  _spent_kobo: 250000,
  _receipt_path: await upload('split-apps-receipt'),
});

const refOf = async (id) => (await get(`orders?select=ref,status&id=eq.${id}`))[0];
const out = {
  customer_id: user.id,
  customer_email: email,
  pending: (await refOf(pending.order_id)).ref,
  prep: (await refOf(prep.order_id)).ref,
  bought: (await refOf(errand.order_id)).ref,
  rider: rider.runner_name ?? rider.email,
  staged_at: new Date().toISOString(),
};
writeFileSync(LIVE, JSON.stringify(out, null, 2));
for (const k of ['pending', 'prep', 'bought']) {
  const o = await refOf(
    { pending: pending.order_id, prep: prep.order_id, bought: errand.order_id }[k],
  );
  console.log(`${k.padEnd(8)} ${o.ref}  ${o.status}`);
}
const pv = await rpcAs(custTok, 'customer_cancel_preview', { _order_id: errand.order_id });
console.log(`bought preview: allowed ${pv.allowed}, refusal ${pv.refusal}`);
