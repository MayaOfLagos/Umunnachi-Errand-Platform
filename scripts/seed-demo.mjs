#!/usr/bin/env node
/**
 * Seed realistic demo data so the admin dashboard has something to show.
 *
 *   pnpm db:seed:demo            # seed (refuses if demo data already exists)
 *   pnpm db:seed:demo --reset    # delete previous demo data, then seed
 *
 * Creates 3 customers, 3 runners, 3 vendor owners (phone users, tagged
 * user_metadata.demo=true), 3 vendors with menus, ~45 orders over the last
 * 7 days weighted toward today, with items, lifecycle events, and wallet
 * transactions. Deterministic — re-seeding produces the same data.
 *
 * Uses the service-role key from .env.local via plain fetch (supabase-js
 * needs Node 22 for WebSocket).
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RESET = process.argv.includes('--reset');

// --- env ---------------------------------------------------------------
const env = Object.fromEntries(
  readFileSync(resolve(root, '.env.local'), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);
const SB = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB || !KEY) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local');
  process.exit(1);
}
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

async function rest(path, init = {}) {
  const res = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers ?? {}) } });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status}: ${body.slice(0, 400)}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
const insert = (table, rows) =>
  rest(table, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(rows) });
const del = (table, filter) => rest(`${table}?${filter}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });

// --- deterministic PRNG -------------------------------------------------
let seed = 20260906;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));

// --- demo user catalogue ------------------------------------------------
const PEOPLE = {
  customers: [
    { name: 'Nzube Okeke', phone: '+2348010000001' },
    { name: 'Amaka Nwosu', phone: '+2348010000002' },
    { name: 'Chidi Okafor', phone: '+2348010000003' },
  ],
  runners: [
    { name: 'Emeka Ude', phone: '+2348010000011', plate: 'ANM-234-KJ' },
    { name: 'Chukwudi Okoro', phone: '+2348010000012', plate: 'ANM-118-QP' },
    { name: 'Ifeanyi Eze', phone: '+2348010000013', plate: 'ANM-402-LM' },
  ],
  vendorOwners: [
    { name: 'Ngozi Obi', phone: '+2348010000021' },
    { name: 'Chika Anyanwu', phone: '+2348010000022' },
    { name: 'Basira Adeyemi', phone: '+2348010000023' },
  ],
};

const VENDORS = [
  {
    name: 'Mama Ngozi Kitchen', slug: 'demo-mama-ngozi', category: 'food', tagline: 'Home-style Igbo dishes',
    menu: [
      { name: 'Jollof rice + beef', price: 350000, section: 'main' },
      { name: 'Egusi soup + pounded yam', price: 400000, section: 'main' },
      { name: 'Zobo drink · 1L', price: 120000, section: 'drink' },
    ],
  },
  {
    name: "Mama Chika's Store", slug: 'demo-mama-chika', category: 'groceries', tagline: 'The market, on your phone',
    menu: [
      { name: 'Garri · 1 paint', price: 180000, section: 'other' },
      { name: 'Palm oil · 1 bottle', price: 250000, section: 'other' },
      { name: 'Fresh tomatoes · basket', price: 350000, section: 'other' },
    ],
  },
  {
    name: 'Iya Basira Amala', slug: 'demo-iya-basira', category: 'food', tagline: 'Amala + ewedu · every day',
    menu: [
      { name: 'Amala + ewedu + gbegiri', price: 280000, section: 'main' },
      { name: 'Peppered snail', price: 500000, section: 'side' },
    ],
  },
];

// --- admin API helpers --------------------------------------------------
async function listDemoUsers() {
  const res = await fetch(`${SB}/auth/v1/admin/users?per_page=1000`, { headers: H });
  const { users = [] } = await res.json();
  return users.filter((u) => u.user_metadata?.demo === true);
}
async function createPhoneUser({ name, phone }, role) {
  const res = await fetch(`${SB}/auth/v1/admin/users`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ phone, phone_confirm: true, user_metadata: { display_name: name, demo: true, role } }),
  });
  if (!res.ok) throw new Error(`create user ${phone} → ${res.status}: ${await res.text()}`);
  return (await res.json()).id;
}
async function deleteUser(id) {
  const res = await fetch(`${SB}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: H });
  if (!res.ok && res.status !== 404) throw new Error(`delete user ${id} → ${res.status}`);
}

// --- reset --------------------------------------------------------------
async function reset() {
  const users = await listDemoUsers();
  if (users.length === 0) { console.log('• no demo users to remove'); return; }
  const ids = users.map((u) => u.id);
  const inList = `in.(${ids.join(',')})`;
  console.log(`• removing demo data for ${ids.length} users`);

  const orders = await rest(`orders?customer_id=${inList}&select=id`);
  if (orders.length) {
    const oid = `in.(${orders.map((o) => o.id).join(',')})`;
    await del('order_events', `order_id=${oid}`);
    await del('order_items', `order_id=${oid}`);
    await del('dispatch_events', `order_id=${oid}`);
    await del('runner_offers', `order_id=${oid}`);
    await del('ratings', `order_id=${oid}`);
    await del('tips', `order_id=${oid}`);
    await del('wallet_transactions', `related_order_id=${oid}`);
    await del('orders', `id=${oid}`);
  }
  await del('wallet_transactions', `wallet_id=${inList}`);
  const vendors = await rest(`vendors?owner_id=${inList}&select=id`);
  if (vendors.length) {
    const vid = `in.(${vendors.map((v) => v.id).join(',')})`;
    await del('menu_items', `vendor_id=${vid}`);
    await del('inventory_items', `vendor_id=${vid}`);
    await del('vendors', `id=${vid}`);
  }
  await del('runner_status', `user_id=${inList}`);
  await del('runners', `user_id=${inList}`);
  for (const id of ids) await deleteUser(id); // cascades profiles, wallets, user_roles
  console.log('✓ demo data removed');
}

// --- seed ---------------------------------------------------------------
async function seedUsers() {
  const out = { customers: [], runners: [], vendorOwners: [] };
  for (const p of PEOPLE.customers) out.customers.push({ ...p, id: await createPhoneUser(p, 'customer') });
  for (const p of PEOPLE.runners) out.runners.push({ ...p, id: await createPhoneUser(p, 'runner') });
  for (const p of PEOPLE.vendorOwners) out.vendorOwners.push({ ...p, id: await createPhoneUser(p, 'vendor_owner') });
  await insert('user_roles', [
    ...out.customers.map((u) => ({ user_id: u.id, role: 'customer' })),
    ...out.runners.map((u) => ({ user_id: u.id, role: 'runner' })),
    ...out.vendorOwners.map((u) => ({ user_id: u.id, role: 'vendor_owner' })),
  ]);
  console.log(`✓ ${out.customers.length + out.runners.length + out.vendorOwners.length} demo users`);
  return out;
}

async function main() {
  if (RESET) await reset();
  else if ((await listDemoUsers()).length > 0) {
    console.error('Demo data already present. Re-run with --reset to replace it.');
    process.exit(1);
  }

  const villages = await rest('villages?select=id,name,location&order=name');
  const markets = await rest('markets?select=id,name,village_id');
  if (!villages.length || !markets.length) {
    throw new Error('villages/markets not seeded — run `supabase db push --include-seed` (seed.sql does not run on a plain push)');
  }
  const villageByName = Object.fromEntries(villages.map((v) => [v.name, v]));
  // PostgREST returns geography as a hex EWKB string (not GeoJSON) and accepts
  // that same string back verbatim, so village/vendor locations round-trip as-is.
  const wkt = (loc) => loc;

  const users = await seedUsers();

  // runners ------------------------------------------------------------
  await insert('runners', users.runners.map((r, i) => ({
    user_id: r.id, vehicle_type: 'motorcycle', plate_number: r.plate,
    rating_avg: [4.9, 4.8, 4.7][i], ratings_count: [128, 96, 41][i], trips_count: [128, 96, 41][i],
    verified_at: new Date().toISOString(),
  })));
  await insert('runner_status', users.runners.map((r, i) => ({
    user_id: r.id, status: i < 2 ? 'online' : 'offline',
  })));
  console.log('✓ 3 runners (2 online)');

  // vendors + menus ----------------------------------------------------
  const vendorVillages = [villageByName['Ozzuh'], villageByName['Umueze'], villageByName['Mgbuke']];
  const vendorRows = await insert('vendors', VENDORS.map((v, i) => ({
    owner_id: users.vendorOwners[i].id, name: v.name, slug: v.slug, tagline: v.tagline,
    category: v.category, status: 'open',
    village_id: vendorVillages[i].id,
    market_id: markets.find((m) => m.village_id === vendorVillages[i].id)?.id ?? markets[0].id,
    location: wkt(vendorVillages[i].location),
    rating_avg: [4.9, 4.9, 4.6][i], ratings_count: [862, 331, 156][i],
    min_order_kobo: 100000, opens_at: '07:00', closes_at: '21:00',
  })));
  const menuRows = await insert('menu_items', vendorRows.flatMap((vr, i) =>
    VENDORS[i].menu.map((m, j) => ({
      vendor_id: vr.id, name: m.name, section: m.section, price_kobo: m.price,
      is_available: true, is_popular: j === 0, display_order: j,
    })),
  ));
  const menuByVendor = {};
  for (const m of menuRows) (menuByVendor[m.vendor_id] ??= []).push(m);
  console.log(`✓ ${vendorRows.length} vendors, ${menuRows.length} menu items`);

  // orders --------------------------------------------------------------
  const now = new Date();
  const lagosOffsetMin = 60; // WAT = UTC+1, no DST
  const lagosNow = new Date(now.getTime() + lagosOffsetMin * 60000);
  const todayLagosStart = new Date(Date.UTC(lagosNow.getUTCFullYear(), lagosNow.getUTCMonth(), lagosNow.getUTCDate()) - lagosOffsetMin * 60000);
  const currentHourLagos = lagosNow.getUTCHours();

  const orders = [];
  const items = [];
  const events = [];
  const txs = [];
  let txn = 0;

  function makeOrder(placedAt, forceStatus) {
    const customer = pick(users.customers);
    const vendor = pick(vendorRows);
    const menu = menuByVendor[vendor.id];
    const lines = [pick(menu)];
    if (rnd() < 0.45) lines.push(pick(menu.filter((m) => m.id !== lines[0].id)) ?? menu[0]);
    const subtotal = lines.reduce((s, m) => s + m.price_kobo * between(1, 2), 0);
    const delivery = between(6, 15) * 10000;
    const service = Math.min(Math.round(subtotal * 0.025), 30000);
    const total = subtotal + delivery + service;
    const custVillage = pick(villages);
    const status = forceStatus ?? (rnd() < 0.9 ? 'delivered' : pick(['cancelled_by_customer', 'failed_no_runner']));
    const isDone = status === 'delivered';
    const runner = isDone || ['runner_accepted', 'picked_up', 'en_route'].includes(status) ? pick(users.runners.slice(0, 2)) : null;
    const t = (min) => new Date(placedAt.getTime() + min * 60000).toISOString();
    const deliveredMin = between(18, 45);
    const order = {
      type: 'vendor_order', status,
      customer_id: customer.id, vendor_id: vendor.id, runner_id: runner?.id ?? null,
      pickup_location: vendor.location, dropoff_location: wkt(custVillage.location),
      delivery_village_id: custVillage.id,
      dropoff_address_line1: `${between(3, 48)} Market Road`, dropoff_label: 'Home',
      distance_meters: between(600, 3800),
      subtotal_kobo: subtotal, delivery_fee_kobo: delivery, service_fee_kobo: service, total_kobo: total,
      pickup_code: String(between(1000, 9999)),
      placed_at: placedAt.toISOString(), created_at: placedAt.toISOString(),
      accepted_at: isDone || runner ? t(2) : null,
      ready_at: isDone || runner ? t(deliveredMin - 12) : null,
      picked_up_at: isDone || status === 'picked_up' || status === 'en_route' ? t(deliveredMin - 9) : null,
      delivered_at: isDone ? t(deliveredMin) : null,
      cancelled_at: status.startsWith('cancelled') || status === 'failed_no_runner' ? t(4) : null,
      eta_minutes: runner && !isDone ? between(4, 12) : null,
      _lines: lines, _customer: customer, _runner: runner, _t: t, _deliveredMin: deliveredMin,
    };
    orders.push(order);
    return order;
  }

  // last 6 days: 4–6 orders/day, business hours
  for (let d = 6; d >= 1; d--) {
    const n = between(4, 6);
    for (let i = 0; i < n; i++) {
      const hour = pick([8, 9, 11, 12, 12, 13, 13, 17, 18, 19, 19, 20]);
      const placed = new Date(todayLagosStart.getTime() - d * 86400000 + hour * 3600000 + between(0, 59) * 60000);
      makeOrder(placed);
    }
  }
  // today: ~18 orders up to the current hour, lunch/dinner weighted, 3 still active
  const todayHours = [7, 8, 9, 10, 11, 12, 12, 12, 13, 13, 13, 14, 15, 16, 17, 18, 18, 19, 19, 20, 20, 21].filter((h) => h <= currentHourLagos);
  const activeStatuses = ['vendor_pending', 'runner_accepted', 'en_route'];
  todayHours.forEach((hour, i) => {
    const placed = new Date(todayLagosStart.getTime() + hour * 3600000 + between(0, 59) * 60000);
    if (placed > now) return;
    const isLatest = i >= todayHours.length - 3;
    makeOrder(placed, isLatest ? activeStatuses[todayHours.length - 1 - i] : undefined);
  });

  const insertedOrders = await insert('orders', orders.map(({ _lines, _customer, _runner, _t, _deliveredMin, ...o }) => o));
  console.log(`✓ ${insertedOrders.length} orders`);

  insertedOrders.forEach((io, idx) => {
    const o = orders[idx];
    for (const m of o._lines) {
      const qty = between(1, 2);
      items.push({ order_id: io.id, source_type: 'menu_item', source_id: m.id, name: m.name, qty, unit_price_kobo: m.price_kobo, subtotal_kobo: m.price_kobo * qty });
    }
    const ev = (type, min, actor) => events.push({ order_id: io.id, type, actor_id: actor ?? null, created_at: o._t(min) });
    ev('created', 0, o._customer.id);
    if (o.status === 'delivered' || o._runner) ev('vendor_accepted', 2, vendorRows.find((v) => v.id === o.vendor_id) && users.vendorOwners[vendorRows.findIndex((v) => v.id === o.vendor_id)].id);
    if (o.status === 'delivered' || ['runner_accepted', 'en_route'].includes(o.status)) ev('runner_accepted', 5, o._runner?.id);
    if (o.status === 'delivered' || o.status === 'en_route') { ev('picked_up', o._deliveredMin - 9, o._runner?.id); ev('en_route', o._deliveredMin - 8, o._runner?.id); }
    if (o.status === 'delivered') {
      ev('delivered', o._deliveredMin, o._runner?.id);
      txs.push({ wallet_id: o._customer.id, type: 'spend', status: 'completed', amount_kobo: o.total_kobo, direction: '-', balance_after: between(2000, 60000) * 100, related_order_id: io.id, idempotency_key: `demo-spend-${txn++}`, created_at: o._t(0) });
      txs.push({ wallet_id: o._runner.id, type: 'payout', status: 'completed', amount_kobo: o.delivery_fee_kobo, direction: '+', balance_after: between(5000, 90000) * 100, related_order_id: io.id, idempotency_key: `demo-earn-${txn++}`, created_at: o._t(o._deliveredMin) });
    } else if (o.status === 'cancelled_by_customer' || o.status === 'failed_no_runner') {
      ev(o.status, 4, o.status === 'failed_no_runner' ? null : o._customer.id);
      txs.push({ wallet_id: o._customer.id, type: 'refund', status: 'completed', amount_kobo: o.total_kobo, direction: '+', balance_after: between(2000, 60000) * 100, related_order_id: io.id, idempotency_key: `demo-refund-${txn++}`, created_at: o._t(5) });
    }
  });
  // a few wallet top-ups so the transactions table shows credits too
  for (const c of users.customers) {
    // related_order_id: null is required — PostgREST bulk inserts need identical keys on every row.
    txs.push({ wallet_id: c.id, type: 'fund', status: 'completed', amount_kobo: between(10, 40) * 100000, direction: '+', balance_after: between(20000, 80000) * 100, related_order_id: null, idempotency_key: `demo-fund-${txn++}`, created_at: new Date(now.getTime() - between(1, 5) * 86400000).toISOString() });
  }

  await insert('order_items', items);
  await insert('order_events', events);
  await insert('wallet_transactions', txs);
  console.log(`✓ ${items.length} items, ${events.length} events, ${txs.length} transactions`);
  console.log('\nOpen http://localhost:3003 — the dashboard is populated. `--reset` to wipe.');
}

main().catch((e) => { console.error('✗', e.message); process.exit(1); });
