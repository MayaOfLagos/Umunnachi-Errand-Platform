#!/usr/bin/env node
/**
 * Seed rich, realistic demo data so every admin page has something to show.
 *
 *   pnpm db:seed:demo            # seed (refuses if demo data already exists)
 *   pnpm db:seed:demo --reset    # delete previous demo data, then seed
 *
 * What it creates (all users tagged user_metadata.demo = true):
 *   - 40 customers, 10 runners (4 online with fresh locations, 3 on delivery,
 *     2 offline, 1 suspended), 12 vendor owners, 1 demo admin ("Ops Lead")
 *   - 12 vendors across food / groceries / pharmacy / other and the 4 markets,
 *     ~35 menu items + ~56 inventory items (with restock events)
 *   - ~250 orders over the last 45 days (≈70 % delivered, customer / vendor /
 *     admin cancellations, failed_no_runner, custom errands, diaspora orders)
 *     with a coherent order_events trail, dispatch_events + runner_offers for
 *     every dispatched order, order_items, ratings, tips
 *   - a time-aware "today" slice: live orders in every active state relative
 *     to the moment the seed runs (vendor_pending ×2, preparing,
 *     ready_for_pickup stuck, runner_offered with pending offers,
 *     runner_accepted, picked_up, en_route) plus delivered orders earlier today
 *   - payment intents (Paystack order payments + wallet top-ups, Stripe
 *     diaspora in GBP/USD, 3 failed with gateway_response events)
 *   - a fully reconciling wallet ledger: every delivered order credits the
 *     vendor (net of commission) and runner; wallet-paid orders debit the
 *     customer (≈75 %, with Paystack top-ups when short) while Paystack /
 *     Stripe-paid orders never touch the wallet; refunds per the cancellation
 *     policy always land in the wallet; referral credits; weekly payouts
 *     (paid / pending / processing / failed with a compensating reversal)
 *   - referrals incl. a fraud-looking chain (7 invitees in 24 h with adjacent
 *     phones, one cancelled first order) and a circular pair
 *   - ~120 notification_log rows over the notification matrix
 *   - VENDOR APP (vendor build): deterministic owner phones +23480100000NN and a
 *     QA email identity per owner (<slug>@vendor.errand.demo); the demo vendor is
 *     Chef Obinna's Grill (+2348010000011) and its credentials are written to
 *     .qa/vendor-credentials.json (git-ignored; `others` lists every owner);
 *     vendor_bank_accounts (8 verified, the demo vendor also has an unverified
 *     legacy one); KYC: 9 approved (one through admin_review_kyc), 1 submitted,
 *     1 changes_requested (through the RPC), 1 not_started; billing: 5 active
 *     (2 Pro, 3 Starter), 1 Pro trialing, 1 past_due inside grace, 1 past_due
 *     beyond grace, 1 expired, 1 cancelled, 1 exempt override, 1 custom 6 %
 *     override, feature overrides (featured_listing on / payouts off with notes),
 *     subscription_payments matching every period; 14 days of attendance
 *     events; vendor_audit_log (stall open/close, logins, menu edits, payouts,
 *     KYC, subscriptions); in-app notifications per owner with read_at on ~60 %
 *   - 3 announcements, 2 pending dual-approval settings proposed by the demo
 *     admin, audit rows from real admin RPC calls (as the QA admin) plus ~10
 *     with ip_address / user_agent
 *   - RUNNER APP (runner build): deterministic rider phones +23480200000NN and a
 *     QA email identity per rider (<slug>@runner.errand.demo); the demo runner is
 *     Obiora Nwankwo (+2348020000003, online with two live offers waiting) and its
 *     credentials go to .qa/runner-credentials.json (git-ignored; `others` lists
 *     every rider and the state they are in); runner_bank_accounts (8 verified,
 *     one rider with none at all, one with only an unverified account);
 *     Know-Your-Runner: 6 approved, 1 approved through admin_review_runner_kyc,
 *     1 submitted and waiting, 1 changes_requested (through the RPC), 1
 *     not_started; runner payouts requested / processing / paid / cancelled
 *     through the real RPCs; runner_audit_log and in-app notifications per rider;
 *     proof-of-delivery paths on ~40 % of delivered orders and a delivery OTP on
 *     every diaspora order plus the live en-route one (the code is in the
 *     credentials file)
 *   - MONEY BUILD (Ngozi): the ten riders are deliberately spread across the
 *     dispatch grades — one platinum, two gold, two silver, one EARNED bronze
 *     (20+ trips and poor numbers, not just "new"), and four inside new-rider
 *     grace who therefore rank silver. No grade is written anywhere: the seed
 *     builds the histories (offers taken and refused with reasons and response
 *     times, jobs finished and handed back to support, ETAs met and missed,
 *     stars, trips inside the rolling window) and then calls
 *     runner_score_recompute_all() and prints what the RPC made of them. Order
 *     volume inside the 30-day score window is roughly double what it is
 *     outside it, because platinum asks one rider for 50 trips in 30 days.
 *   - DELIBERATE WALLET DRIFT on three wallets (see `nudgeDrift`): +₦250, −₦120
 *     and +₦180 written straight to wallets.balance_kobo so /wallet-recon has
 *     something to catch on a customer, a vendor and a runner. Everything else
 *     reconciles to the kobo.
 *
 * Deterministic: a seeded PRNG drives every choice, so re-seeding reproduces
 * the same catalogue (timestamps are relative to "now").
 *
 * Talks to Supabase with plain fetch (Node 20; supabase-js needs Node 22 for
 * WebSocket). Uses the service-role key from .env.local; signs in as the QA
 * admin (.qa/credentials.json) and the demo admin (ops-lead@errand.demo, whose
 * password is generated per run and printed once) to exercise the admin RPCs.
 */
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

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
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!SB || !KEY) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local');
  process.exit(1);
}
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

// --- http helpers -------------------------------------------------------
async function rest(path, init = {}) {
  const res = await fetch(`${SB}/rest/v1/${path}`, {
    ...init,
    headers: { ...H, ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status}: ${body.slice(0, 500)}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
const get = (path) => rest(path);
const patch = (table, filter, body) =>
  rest(`${table}?${filter}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(body),
  });

/** Bulk insert in chunks; PostgREST needs identical keys on every row, so each chunk is normalised. */
async function insert(table, rows, { returning = false, select = '*', chunk = 200 } = {}) {
  // Every object in one PostgREST bulk insert must carry exactly the same keys,
  // so rows that differ have to be grouped rather than padded.
  //
  // This used to pad the union of keys with null, which was harmless only while
  // every column the seed touched was nullable. The moment one runner in a chunk
  // carried `commission_exempt: true`, that key joined the union for the whole
  // chunk and every other runner was sent an explicit null into a `not null
  // default false` column — so a --reset deleted all the demo data and then died
  // on its first runner insert, leaving the shared database half-empty.
  //
  // Grouping by key signature means an absent column takes its DEFAULT instead of
  // NULL, and needs no PostgREST version that supports `missing=default`.
  // Results are written back at their original index so callers that zip the
  // returned rows against their input keep working.
  const out = new Array(rows.length);
  const sig = (r) =>
    Object.keys(r)
      .filter((k) => !k.startsWith('_') && r[k] !== undefined)
      .sort()
      .join(',');
  const groups = new Map();
  rows.forEach((r, i) => {
    const k = sig(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  });
  for (const idxs of groups.values()) {
    for (let i = 0; i < idxs.length; i += chunk) {
      const part = idxs.slice(i, i + chunk);
      const body = part.map((ix) => {
        const o = {};
        for (const [k, v] of Object.entries(rows[ix]))
          if (!k.startsWith('_') && v !== undefined) o[k] = v;
        return o;
      });
      const res = await rest(`${table}${returning ? `?select=${select}` : ''}`, {
        method: 'POST',
        headers: { Prefer: returning ? 'return=representation' : 'return=minimal' },
        body: JSON.stringify(body),
      });
      if (returning)
        part.forEach((ix, n) => {
          out[ix] = res[n];
        });
    }
  }
  return returning ? out : [];
}
/** DELETE where column in (ids), chunked so the URL stays short. */
async function delIn(table, column, ids) {
  for (let i = 0; i < ids.length; i += 80) {
    const part = ids.slice(i, i + 80);
    await rest(`${table}?${column}=in.(${part.join(',')})`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
  }
}
async function count(table, filter = '') {
  const res = await fetch(`${SB}/rest/v1/${table}?select=*${filter ? '&' + filter : ''}`, {
    method: 'HEAD',
    headers: { ...H, Prefer: 'count=exact' },
  });
  return Number((res.headers.get('content-range') ?? '*/0').split('/')[1]);
}

// --- storage helpers ----------------------------------------------------
/**
 * The image every seeded KYC file answer points at. The seed used to record
 * `<id>/<key>/nin.jpg` and upload nothing, so every signed URL for a seeded
 * answer said "Object not found" (fix-second build A3). The image says it is a
 * placeholder, and the answer's recorded size is its real size.
 */
const KYC_PLACEHOLDER = readFileSync(resolve(root, 'scripts/assets/kyc-placeholder.jpg'));
const KYC_PLACEHOLDER_MIME = 'image/jpeg';
const storagePath = (path) => path.split('/').map(encodeURIComponent).join('/');

/** Put the placeholder at each recorded path (overwriting a leftover from an earlier seed). */
async function uploadKycPlaceholders(bucket, paths) {
  for (const path of paths) {
    const res = await fetch(`${SB}/storage/v1/object/${bucket}/${storagePath(path)}`, {
      method: 'POST',
      headers: {
        apikey: KEY,
        Authorization: `Bearer ${KEY}`,
        'Content-Type': KYC_PLACEHOLDER_MIME,
        'x-upsert': 'true',
      },
      body: KYC_PLACEHOLDER,
    });
    if (!res.ok)
      throw new Error(
        `upload ${bucket}/${path} → ${res.status}: ${(await res.text()).slice(0, 300)}`,
      );
  }
}

/** Remove objects by path; a path that is already gone is not an error. */
async function removeObjects(bucket, paths) {
  for (let i = 0; i < paths.length; i += 100) {
    const res = await fetch(`${SB}/storage/v1/object/${bucket}`, {
      method: 'DELETE',
      headers: H,
      body: JSON.stringify({ prefixes: paths.slice(i, i + 100) }),
    });
    if (!res.ok)
      throw new Error(`remove from ${bucket} → ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
}

// --- auth helpers -------------------------------------------------------
async function listDemoUsers() {
  const users = [];
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(`${SB}/auth/v1/admin/users?page=${page}&per_page=200`, { headers: H });
    const body = await res.json();
    const batch = body.users ?? [];
    users.push(...batch.filter((u) => u.user_metadata?.demo === true));
    if (batch.length < 200) break;
  }
  return users;
}
async function createUser(payload) {
  const res = await fetch(`${SB}/auth/v1/admin/users`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify(payload),
  });
  if (!res.ok)
    throw new Error(
      `create user ${payload.phone ?? payload.email} → ${res.status}: ${await res.text()}`,
    );
  return (await res.json()).id;
}
async function deleteUser(id) {
  const res = await fetch(`${SB}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: H });
  if (!res.ok && res.status !== 404) throw new Error(`delete user ${id} → ${res.status}`);
}
async function signIn(email, password) {
  const res = await fetch(`${SB}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  if (!body.access_token)
    throw new Error(`sign in ${email} failed: ${JSON.stringify(body).slice(0, 200)}`);
  return { token: body.access_token, id: body.user.id };
}
async function rpc(session, name, args) {
  const res = await fetch(`${SB}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${session.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args ?? {}),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`rpc ${name} → ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

// --- deterministic PRNG -------------------------------------------------
let seed = 20260907;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const chance = (p) => rnd() < p;
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// --- time ---------------------------------------------------------------
const NOW = Date.now();
const SEC = 1000,
  MIN = 60 * SEC,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;
const LAGOS = 1 * HOUR; // WAT = UTC+1, no DST
const todayStart = (() => {
  const l = new Date(NOW + LAGOS);
  return Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - LAGOS;
})();
const at = (daysAgo, hour, minute = 0) => todayStart - daysAgo * DAY + hour * HOUR + minute * MIN;
const iso = (t) => new Date(t).toISOString();
const dateOnly = (t) => new Date(t).toISOString().slice(0, 10);

// --- geography ------------------------------------------------------------
// [lng, lat] from supabase/seed.sql
const VILLAGE_XY = {
  Ozzuh: [6.9012, 6.1889],
  Mgbuke: [6.9145, 6.1751],
  Umueze: [6.9089, 6.1823],
  Nkwelle: [6.921, 6.1698],
  Nagbana: [6.9058, 6.1934],
};
const MARKET_VILLAGE = {
  'Eke Umunnachi': 'Ozzuh',
  'Afor Igwe': 'Mgbuke',
  Oyeagu: 'Umueze',
  Nkwo: 'Nkwelle',
};
const jitter = ([lng, lat], meters = 400) => {
  const dLat = ((rnd() - 0.5) * 2 * meters) / 111_000;
  const dLng = ((rnd() - 0.5) * 2 * meters) / (111_000 * Math.cos((lat * Math.PI) / 180));
  return [lng + dLng, lat + dLat];
};
const wkt = ([lng, lat]) => `SRID=4326;POINT(${lng.toFixed(6)} ${lat.toFixed(6)})`;
const distanceM = ([lng1, lat1], [lng2, lat2]) => {
  const R = 6371000,
    toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1),
    dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
};

// --- people ----------------------------------------------------------------
const FIRST = [
  'Nzube',
  'Amaka',
  'Chidi',
  'Ngozi',
  'Obinna',
  'Ifeoma',
  'Emeka',
  'Adaeze',
  'Uche',
  'Chinwe',
  'Ikenna',
  'Nneka',
  'Kelechi',
  'Oluchi',
  'Tobenna',
  'Chiamaka',
  'Ebuka',
  'Onyeka',
  'Somto',
  'Adanna',
  'Chukwuemeka',
  'Ugochi',
  'Nnamdi',
  'Ijeoma',
  'Okezie',
  'Chinaza',
  'Uzoma',
  'Nkiru',
  'Chibueze',
  'Amarachi',
  'Ekene',
  'Ogechi',
  'Tochukwu',
  'Munachi',
  'Kosiso',
  'Ifunanya',
  'Chinedu',
  'Olaedo',
  'Dubem',
  'Ozioma',
];
const LAST = [
  'Okeke',
  'Nwosu',
  'Okafor',
  'Obi',
  'Eze',
  'Ude',
  'Okoro',
  'Anyanwu',
  'Nwachukwu',
  'Igwe',
  'Chukwu',
  'Okonkwo',
  'Nnaji',
  'Onwuka',
  'Umeh',
  'Mbah',
  'Ezeh',
  'Agu',
  'Ibe',
  'Nwankwo',
];
const PREFIXES = [
  '803',
  '805',
  '806',
  '807',
  '810',
  '813',
  '814',
  '816',
  '703',
  '706',
  '708',
  '802',
  '808',
  '812',
  '901',
  '902',
  '903',
  '905',
  '906',
  '907',
  '908',
  '909',
  '915',
  '916',
];
const BANKS = [
  'Access Bank',
  'GTBank',
  'Zenith Bank',
  'First Bank',
  'UBA',
  'OPay',
  'Moniepoint',
  'Kuda',
];
const usedPhones = new Set();
function phone() {
  let p;
  do p = `+234${pick(PREFIXES)}${String(between(1000000, 9999999))}`;
  while (usedPhones.has(p));
  usedPhones.add(p);
  return p;
}
function phoneNear(base, delta) {
  const p = '+' + (BigInt(base.slice(1)) + BigInt(delta)).toString();
  usedPhones.add(p);
  return p;
}

const CUSTOMERS = Array.from({ length: 40 }, (_, i) => ({
  name: `${FIRST[i]} ${LAST[(i * 7 + 3) % LAST.length]}`,
  phone: phone(),
  village: pick(Object.keys(VILLAGE_XY)),
}));
// fraud chain: customer 5 refers customers 30..36 whose numbers sit next to hers
for (let k = 0; k < 7; k++)
  CUSTOMERS[30 + k].phone = phoneNear(CUSTOMERS[5].phone, [-3, -2, -1, 1, 2, 3, 4][k]);

const RUNNERS = [
  { name: 'Emeka Ude', vehicle: 'motorcycle', plate: 'ANM-234-KJ' },
  { name: 'Chukwudi Okoro', vehicle: 'motorcycle', plate: 'ANM-118-QP' },
  { name: 'Ifeanyi Eze', vehicle: 'motorcycle', plate: 'ANM-402-LM' },
  { name: 'Obiora Nwankwo', vehicle: 'bicycle', plate: null },
  { name: 'Kingsley Agu', vehicle: 'motorcycle', plate: 'AWK-771-BC' },
  { name: 'Chisom Mbah', vehicle: 'motorcycle', plate: 'ANM-905-XY' },
  { name: 'Tobe Onwuka', vehicle: 'car', plate: 'AWK-320-GH' },
  { name: 'Nnaemeka Ibe', vehicle: 'motorcycle', plate: 'ANM-660-DD' },
  { name: 'Uchenna Nnaji', vehicle: 'foot', plate: null },
  { name: 'Sopuruchi Umeh', vehicle: 'motorcycle', plate: 'ANM-088-TT' },
].map((r, i) => ({
  ...r,
  // Deterministic, like the vendor owners: riders are +23480200000NN, vendors +23480100000NN.
  phone: `+23480200000${String(i).padStart(2, '0')}`,
  slug: r.name.toLowerCase().replace(/[^a-z]+/g, '-'),
}));
RUNNERS.forEach((r) => usedPhones.add(r.phone));
// index: 0..2 on delivery today · 3..6 online · 7..8 offline · 9 suspended (via RPC)
// The rider the QA harness signs in as: online, approved, one verified bank
// account, and two live offers waiting for him when the seed finishes.
const DEMO_RUNNER = 3;
const RUNNER_QA_EMAIL_DOMAIN = 'runner.errand.demo';
// Know-Your-Runner state per index. `approved_by_rpc` is seeded `submitted` and
// then approved through admin_review_runner_kyc so the trail is real. Anything
// that is not approved leaves runners.verified_at null, which is exactly what
// runner_set_status refuses to let go online — riders 7..9 are offline or
// suspended for that reason, not by coincidence.
const RUNNER_KYC = {
  5: 'approved_by_rpc',
  7: 'submitted',
  8: 'changes_requested',
  9: 'not_started',
};
// Bank state per index: 'verified' (default), 'none', 'unverified', 'both'.
const RUNNER_BANK = { 4: 'both', 6: 'none', 8: 'unverified' };

/**
 * How each rider actually rides (money build, Ngozi). A demo database where
 * every runner is bronze proves nothing about a ranking whose whole point is
 * telling riders apart, so the ten riders are deliberately spread across the
 * grades — and by history, not by writing a grade into the column.
 * `runner_score_recompute_all()` at the end of the seed reads those histories
 * and arrives at the grade on its own; if these numbers stop producing the
 * spread, the last thing the seed prints will say so.
 *
 *   want    the grade this history is aimed at, checked at the end
 *   share   relative pull on orders — this rider's share of the trips
 *   accept  how often they answer an offer yes
 *   ontime  how often they beat the ETA they quoted going en route
 *   stars   what customers leave them
 *   bail    how often they accept a job and then hand it back to support
 *
 * The two worth opening the app for:
 *   index 2  Ekene — platinum: the busiest rider in town, and it shows
 *   index 6  Nnaemeka — the only EARNED bronze: 20+ trips, poor numbers. Every
 *            other low-scoring rider here is inside new-rider grace and ranks
 *            silver, which is the entire point of pre-mortem 5.3.
 */
const RUNNER_PROFILE = [
  { want: 'gold', share: 16, accept: 0.86, ontime: 0.72, stars: [5, 5, 4, 4, 4], bail: 0.01 },
  { want: 'silver', share: 12, accept: 0.58, ontime: 0.36, stars: [4, 4, 3, 3, 3], bail: 0.04 },
  { want: 'platinum', share: 28, accept: 0.96, ontime: 0.94, stars: [5, 5, 5, 5, 4], bail: 0.0 },
  { want: 'gold', share: 18, accept: 0.88, ontime: 0.76, stars: [5, 5, 4, 4, 4], bail: 0.01 }, // DEMO_RUNNER
  { want: 'silver', share: 13, accept: 0.58, ontime: 0.44, stars: [4, 4, 3, 3, 3], bail: 0.04 },
  { want: 'grace', share: 5, accept: 0.8, ontime: 0.76, stars: [5, 4, 4], bail: 0.02 },
  { want: 'bronze', share: 15, accept: 0.32, ontime: 0.15, stars: [3, 2, 2, 2, 2], bail: 0.16 },
  { want: 'new', share: 2, accept: 0.86, ontime: 0.8, stars: [5, 4], bail: 0.0 },
  { want: 'grace', share: 3, accept: 0.6, ontime: 0.58, stars: [4, 3, 3], bail: 0.03 },
  { want: 'grace', share: 2, accept: 0.5, ontime: 0.5, stars: [3, 3], bail: 0.05 },
];
// The rider who first went online six days ago. New-rider grace needs somebody
// to protect, or nobody notices the day it stops working.
const RUNNER_NEW = 7;
// The offer takeover's reason picker. Mirrors runner_respond_to_offer exactly.
const DECLINE_REASONS = [
  'too_far',
  'unsafe_area',
  'vehicle_problem',
  'load_too_big',
  'wrong_direction',
  'taking_a_break',
  'other',
];
// What a rider says when they accept a job and then hand it back. Completion
// rate is the component that punishes this, and until now the seed had no such
// order at all: every `disputed` order here was one delivered first and argued
// about afterwards.
const RUNNER_BAIL_REASONS = [
  'Bike broke down at Nkwo junction, I cannot go further',
  'I cannot find the compound and the number is switched off',
  'Rain is too heavy, the road to Oyeagu is flooded',
  'The load is bigger than what the order said',
  'Family emergency, I have to stop for today',
];

const M = (name, price, section, extra = {}) => ({
  name,
  price_kobo: price * 100,
  section,
  ...extra,
});
const I = (name, price, unit, stock, tag, extra = {}) => ({
  name,
  price_kobo: price * 100,
  unit,
  stock_qty: stock,
  category_tag: tag,
  ...extra,
});
const VENDORS = [
  {
    name: 'Mama Ngozi Kitchen',
    slug: 'mama-ngozi-kitchen',
    category: 'food',
    market: 'Eke Umunnachi',
    tagline: 'Home-style Igbo dishes',
    owner: 'Ngozi Obi',
    status: 'open',
    verified: true,
    featured: true,
    menu: [
      M('Jollof rice + beef', 3500, 'main', { is_popular: true }),
      M('Egusi soup + pounded yam', 4000, 'main', { is_popular: true }),
      M('Ofe nsala + fufu', 4200, 'main'),
      M('Fried rice + chicken', 3800, 'main'),
      M('Moi moi', 800, 'side'),
      M('Peppered goat meat', 2500, 'side', { is_spicy: true }),
      M('Zobo (1L)', 1200, 'drink'),
      M('Chapman', 1500, 'drink'),
    ],
  },
  {
    name: 'Iya Basira Amala',
    slug: 'iya-basira-amala',
    category: 'food',
    market: 'Oyeagu',
    tagline: 'Amala + ewedu · every day',
    owner: 'Basira Adeyemi',
    status: 'open',
    verified: true,
    featured: false,
    menu: [
      M('Amala + ewedu + gbegiri', 2800, 'main', { is_popular: true }),
      M('Amala + efo riro', 3000, 'main'),
      M('Ewa agoyin + bread', 1800, 'main'),
      M('Peppered snail', 5000, 'side', { is_spicy: true }),
      M('Assorted meat', 2000, 'side'),
      M('Fanta (50cl)', 500, 'drink'),
      M('Pure water (bag)', 300, 'drink'),
    ],
  },
  {
    name: "Chef Obinna's Grill",
    slug: 'chef-obinna-grill',
    category: 'food',
    market: 'Nkwo',
    tagline: 'Fish, suya and bole from the grill',
    owner: 'Obinna Okafor',
    status: 'open',
    verified: true,
    featured: true,
    menu: [
      M('Grilled catfish', 6500, 'main', { is_popular: true }),
      M('Chicken suya platter', 4500, 'main', { is_spicy: true }),
      M('Beef suya', 2500, 'starter', { is_spicy: true }),
      M('Bole + sauce', 1500, 'side'),
      M('Chips + chicken', 3200, 'main'),
      M('Malt', 700, 'drink'),
      M('Fruit smoothie', 2000, 'drink', { is_new: true }),
    ],
  },
  {
    name: "Nkechi's Pot",
    slug: 'nkechis-pot',
    category: 'food',
    market: 'Afor Igwe',
    tagline: 'Soups the way Mgbuke likes them',
    owner: 'Nkechi Nwachukwu',
    status: 'closed',
    verified: true,
    featured: false,
    menu: [
      M('Oha soup + fufu', 3800, 'main', { is_popular: true }),
      M('Okro soup + eba', 3200, 'main'),
      M('Abacha (African salad)', 2500, 'starter'),
      M('Nkwobi', 4500, 'side', { is_spicy: true }),
      M('Ugba', 1500, 'side'),
      M('Palm wine (1L)', 1200, 'drink'),
      M('Jollof spaghetti', 2800, 'main', { is_new: true }),
    ],
  },
  {
    name: 'Uche Suya Spot',
    slug: 'uche-suya-spot',
    category: 'food',
    market: 'Eke Umunnachi',
    tagline: 'Suya till late',
    owner: 'Uche Chukwu',
    // Fix-first build F1: a stall whose KYC is not approved is never open.
    status: 'closed',
    verified: false,
    featured: false,
    menu: [
      M('Beef suya', 2000, 'main', { is_popular: true, is_spicy: true }),
      M('Ram suya', 3500, 'main', { is_spicy: true }),
      M('Kilishi (100g)', 3000, 'side'),
      M('Masa (6 pieces)', 1200, 'side'),
      M('Suya combo', 5500, 'combo'),
      M('Coke (50cl)', 500, 'drink'),
    ],
  },
  {
    name: "Mama Chika's Store",
    slug: 'mama-chika-store',
    category: 'groceries',
    market: 'Afor Igwe',
    tagline: 'The market, on your phone',
    owner: 'Chika Anyanwu',
    status: 'open',
    verified: true,
    featured: true,
    commission: 8.5,
    inventory: [
      I('Garri', 1800, 'paint', 24, 'staples'),
      I('Palm oil', 2500, 'bottle', 18, 'oils'),
      I('Fresh tomatoes', 3500, 'basket', 6, 'produce'),
      I('Rice (5kg)', 9500, 'bag', 12, 'staples'),
      I('Yam', 2200, 'tuber', 30, 'produce'),
      I('Beans', 4000, 'custard', 9, 'staples'),
      I('Onions', 6000, 'bag', 4, 'produce'),
      I('Crayfish', 1500, 'custard', 15, 'condiments'),
    ],
  },
  {
    name: 'Eke Market Fresh',
    slug: 'eke-market-fresh',
    category: 'groceries',
    market: 'Eke Umunnachi',
    tagline: 'Picked this morning',
    owner: 'Adaeze Eze',
    status: 'open',
    verified: true,
    featured: false,
    inventory: [
      I('Ugu leaves', 500, 'bunch', 40, 'produce'),
      I('Okro', 800, 'bunch', 22, 'produce'),
      I('Pepper', 3000, 'basket', 5, 'produce'),
      I('Plantain', 3500, 'bunch', 10, 'produce'),
      I('Egusi', 1800, 'custard', 14, 'condiments'),
      I('Stockfish', 2500, 'piece', 3, 'protein'),
      I('Dry fish', 1200, 'piece', 20, 'protein'),
      I('Vegetable oil', 2800, 'litre', 16, 'oils'),
    ],
  },
  {
    name: 'Oyeagu Provisions',
    slug: 'oyeagu-provisions',
    category: 'groceries',
    market: 'Oyeagu',
    tagline: 'Provisions and household',
    owner: 'Ikenna Igwe',
    status: 'open',
    verified: true,
    featured: false,
    inventory: [
      I('Indomie (carton of 40)', 7500, 'piece', 8, 'packaged'),
      I('Peak milk', 1800, 'tin', 25, 'packaged'),
      I('Milo (400g)', 3200, 'tin', 12, 'packaged'),
      I('Sugar (1kg)', 1500, 'pack', 30, 'staples'),
      I('Semovita (1kg)', 1400, 'pack', 18, 'staples'),
      I('Loaf of bread', 1000, 'piece', 0, 'bakery'),
      I('Eggs', 4500, 'crate', 7, 'protein'),
      I('Detergent (1kg)', 2200, 'pack', 11, 'household'),
    ],
  },
  {
    name: 'Nkwo Farm Produce',
    slug: 'nkwo-farm-produce',
    category: 'groceries',
    market: 'Nkwo',
    tagline: 'Straight from the farm',
    owner: 'Nnamdi Okonkwo',
    status: 'pending_review',
    verified: false,
    featured: false,
    inventory: [
      I('Cassava', 2500, 'basket', 9, 'produce'),
      I('Cocoyam', 900, 'tuber', 26, 'produce'),
      I('Sweet potato', 4500, 'bag', 5, 'produce'),
      I('Fresh corn (6 cobs)', 1500, 'pack', 12, 'produce'),
      I('Groundnut', 700, 'custard', 20, 'snacks'),
      I('Palm fruit', 3000, 'basket', 4, 'produce'),
      I('Bitter leaf', 400, 'bunch', 15, 'produce'),
    ],
  },
  {
    name: 'Chidera Pharmacy',
    slug: 'chidera-pharmacy',
    category: 'pharmacy',
    market: 'Oyeagu',
    tagline: 'Licensed · PCN 04412',
    owner: 'Chidera Nnaji',
    status: 'open',
    verified: true,
    featured: false,
    commission: 12,
    inventory: [
      I('Paracetamol 500mg', 400, 'pack', 60, 'analgesics'),
      I('Amoxicillin 500mg', 1500, 'pack', 22, 'antibiotics'),
      I('Malaria kit (ACT)', 2800, 'pack', 14, 'antimalarials'),
      I('Vitamin C (100 tablets)', 1200, 'pack', 30, 'vitamins'),
      I('ORS (5 sachets)', 600, 'pack', 3, 'first-aid'),
      I('Glucose test strips (50)', 4500, 'pack', 6, 'diagnostics'),
      I('Hand sanitizer (250ml)', 1500, 'bottle', 18, 'hygiene'),
      I('Face masks (50)', 2500, 'pack', 9, 'hygiene'),
    ],
  },
  {
    name: 'Ozzuh HealthPlus',
    slug: 'ozzuh-healthplus',
    category: 'pharmacy',
    market: 'Eke Umunnachi',
    tagline: 'Open till 10pm',
    owner: 'Oluchi Onwuka',
    status: 'open',
    verified: true,
    featured: false,
    inventory: [
      I('Ibuprofen 400mg', 600, 'pack', 35, 'analgesics'),
      I('Cough syrup', 1800, 'bottle', 12, 'cold-flu'),
      I('Multivitamin (30 tablets)', 2500, 'pack', 16, 'vitamins'),
      I('Insulin pen', 12000, 'piece', 2, 'chronic'),
      I('Plaster', 500, 'roll', 25, 'first-aid'),
      I('Antiseptic (500ml)', 2200, 'bottle', 10, 'first-aid'),
      I('Pregnancy test kit', 800, 'piece', 20, 'diagnostics'),
      I('Zinc tablets', 900, 'pack', 14, 'vitamins'),
    ],
  },
  {
    name: 'Ikenna Gas & Household',
    slug: 'ikenna-gas-household',
    category: 'other',
    market: 'Nkwo',
    tagline: 'Gas refills and home essentials',
    owner: 'Ikenna Umeh',
    // Fix-first build F1: a stall whose KYC is not approved is never open.
    status: 'closed',
    verified: true,
    featured: false,
    inventory: [
      I('Cooking gas refill (12.5kg)', 14500, 'piece', 20, 'fuel'),
      I('Kerosene (4L)', 6000, 'piece', 10, 'fuel'),
      I('Candles', 800, 'pack', 40, 'household'),
      I('Matches', 300, 'roll', 50, 'household'),
      I('Torchlight', 2500, 'piece', 8, 'household'),
      I('Mosquito coil', 700, 'pack', 30, 'household'),
      I('Bucket (20L)', 3500, 'piece', 6, 'household'),
      I('Broom', 1200, 'piece', 15, 'household'),
    ],
  },
];
// index 10 (Ozzuh HealthPlus) gets suspended via RPC at the end so the audit trail is real.
const VENDOR_TO_SUSPEND = 10;
// The vendor the QA harness signs in as (Chef Obinna's Grill, +2348010000011).
const DEMO_VENDOR = 2;
const QA_EMAIL_DOMAIN = 'vendor.errand.demo';
// Deterministic owner phones: the demo vendor is 11, the rest follow in index order.
const ownerPhoneFor = (i) =>
  `+23480100000${i === DEMO_VENDOR ? 11 : i < DEMO_VENDOR ? 12 + i : 11 + i}`;
// Know-Your-Vendor state per vendor index (default approved). Chidera (9) is
// seeded `submitted` and approved through admin_review_kyc; Uche Suya (4) gets
// changes_requested through the RPC; Ikenna (11) waits in the queue.
const VENDOR_KYC = {
  4: 'changes_requested',
  8: 'not_started',
  9: 'approved_by_rpc',
  11: 'submitted',
};
// Billing state per vendor index (missing = platform commission, no subscription).
const VENDOR_BILLING = {
  0: { plan: 'pro', status: 'active', paid: 3 },
  2: { plan: 'pro', status: 'active', paid: 2 },
  1: {
    plan: 'starter',
    status: 'active',
    paid: 4,
    feature: ['featured_listing', true, 'Market-day promotion: featured through September'],
  },
  5: { plan: 'starter', status: 'active', paid: 2, cancelAtPeriodEnd: true },
  4: { plan: 'starter', status: 'active', paid: 1 },
  7: { plan: 'pro', status: 'trialing', source: 'admin', note: '14-day trial granted by ops' },
  3: { plan: 'starter', status: 'past_due', endedDaysAgo: 1, paid: 2 },
  9: {
    plan: 'starter',
    status: 'past_due',
    endedDaysAgo: 6,
    paid: 3,
    feature: [
      'payouts',
      false,
      'Payouts held: bank account name mismatch — vendor asked to re-verify',
    ],
  },
  10: { plan: 'pro', status: 'expired', endedDaysAgo: 40, paid: 2 },
  11: { plan: 'starter', status: 'cancelled', paid: 2 },
  6: { override: { mode: 'exempt', note: 'Founding vendor — commission waived for the pilot' } },
  8: { override: { mode: 'custom_pct', custom_fee_pct: 6, note: 'Negotiated farm-produce rate' } },
};

const DROPOFF_LABELS = ['Home', 'Office', "Mama's compound", 'Shop', 'School gate', 'Church'];
const STREETS = [
  'Market Road',
  'Umunnachi Road',
  'Eke Lane',
  'St. Mary Street',
  'Ozzuh Close',
  'Afor Igwe Road',
  'Nkwo Junction',
  'Oyeagu Street',
];
const CANCEL_REASONS = [
  'Changed my mind',
  'Ordered by mistake',
  'Taking too long',
  'Found it cheaper nearby',
  'Wrong address entered',
];
const VENDOR_DECLINE_REASONS = [
  'Item sold out',
  'Kitchen closing early',
  'Too many orders right now',
  'Power outage, cannot cook',
];
const ERRANDS = [
  { d: 'Buy 2 tubers of yam and a bottle of palm oil at Eke market', budget: 6000 },
  { d: 'Pick up my dry cleaning from Blessing Laundry and drop at the office', budget: 2500 },
  { d: 'Collect the prescription from Chidera Pharmacy, name Nwosu', budget: 4000 },
  { d: 'Buy a 12.5kg gas refill and bring it to the compound', budget: 15000 },
  { d: 'Get 4 loaves of bread and 1 crate of eggs from Oyeagu', budget: 9000 },
  { d: 'Pay NEPA bill at the Nkwelle office, receipt to me', budget: 12000 },
  { d: 'Buy phone charger (Type-C) from any shop at Nkwo', budget: 3500 },
  { d: 'Pick up a parcel from the bus park (Peace Mass, waybill 4471)', budget: 2000 },
];
const RATING_TAGS = {
  runner: ['fast', 'polite', 'knows_area', 'careful'],
  vendor: ['tasty', 'fresh', 'good_portion', 'well_packed'],
};
const RATING_COMMENTS = [
  'Delivered hot, thank you!',
  'Runner was very polite.',
  'A bit late but food was great.',
  'Perfect, will order again.',
  'Packaging could be better.',
  null,
  null,
  null,
];

// --- reset ---------------------------------------------------------------
async function reset() {
  const users = await listDemoUsers();
  if (users.length === 0) {
    console.log('• no demo users to remove');
    return;
  }
  const ids = users.map((u) => u.id);
  console.log(`• removing demo data for ${ids.length} users`);
  const entityIds = [...ids];

  // referrals reference orders (invitee_first_order_id, no cascade) → delete first
  for (let i = 0; i < ids.length; i += 80) {
    const part = ids.slice(i, i + 80).join(',');
    const refs = await get(
      `referrals?select=id&or=(referrer_id.in.(${part}),invitee_id.in.(${part}))`,
    );
    entityIds.push(...refs.map((r) => r.id));
    await rest(`referrals?or=(referrer_id.in.(${part}),invitee_id.in.(${part}))`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
  }

  const orders = [];
  for (let i = 0; i < ids.length; i += 80) {
    orders.push(
      ...(await get(`orders?customer_id=in.(${ids.slice(i, i + 80).join(',')})&select=id`)),
    );
  }
  const oids = orders.map((o) => o.id);
  if (oids.length) {
    for (const t of [
      'order_events',
      'order_items',
      'dispatch_events',
      'runner_offers',
      'ratings',
      'tips',
    ])
      await delIn(t, 'order_id', oids);
    await delIn('notification_log', 'related_order_id', oids);
    await delIn('wallet_transactions', 'related_order_id', oids);
    // platform_ledger.related_order_id is `on delete set null`, so dropping the
    // orders would leave the platform's income rows behind with nothing to
    // point at. They go first, by hand.
    await delIn('platform_ledger', 'related_order_id', oids);
    await delIn('payment_intents', 'order_id', oids);
    await delIn('orders', 'id', oids);
    entityIds.push(...oids);
  }
  const payouts = [];
  for (let i = 0; i < ids.length; i += 80)
    payouts.push(
      ...(await get(`payouts?user_id=in.(${ids.slice(i, i + 80).join(',')})&select=id`)),
    );
  await delIn('wallet_transactions', 'wallet_id', ids);
  await delIn('wallet_transactions', 'actor_id', ids);
  await delIn('platform_ledger', 'related_user_id', ids);
  await delIn('payouts', 'user_id', ids);
  await delIn('payment_intents', 'user_id', ids);
  await delIn('notification_log', 'user_id', ids);
  entityIds.push(...payouts.map((p) => p.id));

  const vendors = [];
  for (let i = 0; i < ids.length; i += 80)
    vendors.push(
      ...(await get(`vendors?owner_id=in.(${ids.slice(i, i + 80).join(',')})&select=id`)),
    );
  const vids = vendors.map((v) => v.id);
  if (vids.length) {
    // The KYC placeholders the seed uploaded, before the answers that name them
    // cascade away with the vendors.
    const vendorKycFiles = [];
    for (let i = 0; i < vids.length; i += 80)
      vendorKycFiles.push(
        ...(await get(
          `vendor_kyc_answers?vendor_id=in.(${vids.slice(i, i + 80).join(',')})&file_path=not.is.null&select=file_path`,
        )),
      );
    await removeObjects(
      'vendor-kyc',
      vendorKycFiles.map((a) => a.file_path),
    );
    await delIn('menu_items', 'vendor_id', vids);
    await delIn('inventory_items', 'vendor_id', vids);
    await delIn('vendors', 'id', vids);
    entityIds.push(...vids);
  }
  const runnerKycFiles = [];
  for (let i = 0; i < ids.length; i += 80)
    runnerKycFiles.push(
      ...(await get(
        `runner_kyc_answers?runner_id=in.(${ids.slice(i, i + 80).join(',')})&file_path=not.is.null&select=file_path`,
      )),
    );
  await removeObjects(
    'runner-kyc',
    runnerKycFiles.map((a) => a.file_path),
  );
  await delIn('runner_locations', 'user_id', ids);
  await delIn('runner_status', 'user_id', ids);
  await delIn('runners', 'user_id', ids);

  const anns = [];
  for (let i = 0; i < ids.length; i += 80)
    anns.push(
      ...(await get(`announcements?created_by=in.(${ids.slice(i, i + 80).join(',')})&select=id`)),
    );
  await delIn(
    'announcements',
    'id',
    anns.map((a) => a.id),
  );
  entityIds.push(...anns.map((a) => a.id));
  await delIn('admin_settings_pending', 'proposed_by', ids);
  await delIn('wallet_recon_runs', 'ran_by', ids);
  await delIn('audit_log', 'actor_id', ids);
  await delIn('audit_log', 'entity_id', entityIds);

  for (const id of ids) await deleteUser(id); // cascades profiles, wallets, user_roles, referral_codes
  console.log('✓ demo data removed');
}

// --- seed ---------------------------------------------------------------
async function main() {
  if (RESET) await reset();
  else if ((await listDemoUsers()).length > 0) {
    console.error('Demo data already present. Re-run with --reset to replace it.');
    process.exit(1);
  }

  const villages = await get('villages?select=id,name&order=name');
  const markets = await get('markets?select=id,name,village_id');
  if (!villages.length || !markets.length) {
    throw new Error(
      'villages/markets not seeded — run `supabase db push --include-seed` (seed.sql does not run on a plain push)',
    );
  }
  const villageId = Object.fromEntries(villages.map((v) => [v.name, v.id]));
  const marketByName = Object.fromEntries(markets.map((m) => [m.name, m]));
  const settings = Object.fromEntries(
    (await get('admin_settings?select=key,value')).map((s) => [s.key, s.value]),
  );
  const refundPolicy = settings['cancellation.refund_pct'] ?? {};
  const platformCommission = Number(settings['pricing.vendor_commission_pct'] ?? 10);
  const referralReward = Number(settings['referral.reward_referrer_kobo'] ?? 50000);
  /** A pricing setting as a number, with the same default the SQL engine uses. */
  const priced = (key, fallback) => {
    const v = Number(settings[key]);
    return Number.isFinite(v) ? v : fallback;
  };
  // orders.runner_fee_kobo arrives with the money build (20260911000001). Seed
  // it when it is there so the demo data is consistent with the pricing engine,
  // and stay silent when it is not, so this script still runs against an older
  // database.
  const hasRunnerFee = await get('orders?select=runner_fee_kobo&limit=1')
    .then(() => true)
    .catch(() => false);
  if (!hasRunnerFee)
    console.log('· orders.runner_fee_kobo not present yet — skipping the runner fee column');

  // runners.commission_* arrives with 20260911000003. Same treatment: seed the
  // three billing states when the columns are there, stay silent when they are
  // not. Without this every demo rider resolves to the platform default and
  // there is nothing on screen to show an override or an exemption working.
  const hasRunnerCommission = await get('runners?select=commission_pct&limit=1')
    .then(() => true)
    .catch(() => false);
  if (!hasRunnerCommission)
    console.log(
      '· runners.commission_* not present yet — every demo rider will resolve to the platform default',
    );

  // ---- 1. users ------------------------------------------------------------
  // The demo admin exists so a second admin can propose dual-approval settings
  // and author announcements. Its password is generated per run (never stored
  // in the repo) and printed once; it is tagged demo=true like every other demo
  // user, so `--reset` removes it.
  const DEMO_ADMIN = {
    email: 'ops-lead@errand.demo',
    password: randomBytes(18).toString('base64url'),
    name: 'Ops Lead (demo)',
  };
  const demoAdminId = await createUser({
    email: DEMO_ADMIN.email,
    password: DEMO_ADMIN.password,
    email_confirm: true,
    user_metadata: { display_name: DEMO_ADMIN.name, demo: true, role: 'admin' },
  });
  console.log(
    `• demo admin ${DEMO_ADMIN.email} — password (dev only, shown once, not stored): ${DEMO_ADMIN.password}`,
  );
  for (const c of CUSTOMERS)
    c.id = await createUser({
      phone: c.phone,
      phone_confirm: true,
      user_metadata: { display_name: c.name, demo: true, role: 'customer' },
    });
  for (const r of RUNNERS) {
    r.email = `${r.slug}@${RUNNER_QA_EMAIL_DOMAIN}`;
    r.password = randomBytes(9).toString('base64url'); // QA identity; only the demo rider's is written anywhere (.qa/)
    r.id = await createUser({
      phone: r.phone,
      phone_confirm: true,
      email: r.email,
      email_confirm: true,
      password: r.password,
      user_metadata: { display_name: r.name, demo: true, role: 'runner' },
    });
  }
  VENDORS.forEach((v, i) => {
    v.ownerPhone = ownerPhoneFor(i);
    usedPhones.add(v.ownerPhone);
    v.ownerEmail = `${v.slug}@${QA_EMAIL_DOMAIN}`;
    v.ownerPassword = randomBytes(9).toString('base64url'); // QA identity; only the demo vendor's is written anywhere (.qa/)
  });
  for (const v of VENDORS) {
    v.ownerId = await createUser({
      phone: v.ownerPhone,
      phone_confirm: true,
      email: v.ownerEmail,
      email_confirm: true,
      password: v.ownerPassword,
      user_metadata: { display_name: v.owner, demo: true, role: 'vendor_owner' },
    });
  }
  await insert('user_roles', [
    { user_id: demoAdminId, role: 'admin' },
    ...CUSTOMERS.map((c) => ({ user_id: c.id, role: 'customer' })),
    ...RUNNERS.map((r) => ({ user_id: r.id, role: 'runner' })),
    ...VENDORS.map((v) => ({ user_id: v.ownerId, role: 'vendor_owner' })),
  ]);
  // villages + backdated join dates (profiles.created_at drives "joined")
  for (const c of CUSTOMERS) {
    c.joined = NOW - between(2, 60) * DAY - between(0, 23) * HOUR;
    await patch('profiles', `id=eq.${c.id}`, {
      village_id: villageId[c.village],
      created_at: iso(c.joined),
    });
  }
  for (const [i, r] of RUNNERS.entries()) {
    r.village = pick(Object.keys(VILLAGE_XY));
    // The new rider signed up last week; everyone else has been here a while.
    // first_online_at follows joined, and that is the clock the 30-day
    // new-rider grace window runs on (pre-mortem 5.3).
    r.joined = i === RUNNER_NEW ? NOW - 6 * DAY : NOW - between(30, 120) * DAY;
    await patch('profiles', `id=eq.${r.id}`, {
      village_id: villageId[r.village],
      created_at: iso(r.joined),
    });
  }
  console.log(`✓ ${CUSTOMERS.length + RUNNERS.length + VENDORS.length + 1} demo users`);

  // ---- 2. runners ------------------------------------------------------------
  // Bank details are NOT written to runners.bank_* any more: 20260909000003 moves
  // any such write into runner_bank_accounts as an UNVERIFIED legacy account and
  // nulls the columns, which would quietly give every rider a junk account. The
  // real accounts are inserted below.
  RUNNERS.forEach((r, i) => {
    r.kyc = RUNNER_KYC[i] ?? 'approved';
    r.bank = RUNNER_BANK[i] ?? 'verified';
    r.verified = r.kyc === 'approved'; // approved_by_rpc / submitted / changes_requested / not_started start unverified
    r.prefs =
      i === DEMO_RUNNER
        ? { theme: 'system', offer_sound: true, keep_screen_awake: true }
        : i === 1
          ? { theme: 'dark', offer_sound: true }
          : i === 6
            ? { theme: 'light' }
            : {};
  });
  // Commission (20260911000003): three states, so every branch of
  // runner_commission_resolve is reachable in the demo data and the admin has
  // something to look at. Index 4 (Kingsley Agu) is the rider whose settled
  // trip the money-build audit follows; index 3 is the QA rider, deliberately
  // left on the platform default so the offer card shows the standard line.
  //   · everyone else  — no override: 10% capped ₦200 from admin_settings
  //   · index 5        — a custom rate: 5% capped ₦100
  //   · index 8        — exempt: charged nothing at all
  const RUNNER_COMMISSION = {
    5: {
      commission_pct: 5.0,
      commission_max_kobo: 10000,
      commission_note: 'Founding rider — half rate through their first year',
      commission_set_at: iso(NOW - 40 * DAY),
    },
    8: {
      commission_exempt: true,
      commission_note: 'Delivers on foot inside Umunnachi; exempt while the walking pilot runs',
      commission_set_at: iso(NOW - 12 * DAY),
    },
  };
  await insert(
    'runners',
    RUNNERS.map((r, i) => ({
      user_id: r.id,
      vehicle_type: r.vehicle,
      plate_number: r.plate,
      preferences: r.prefs,
      verified_at: r.verified ? iso(r.joined + 2 * DAY) : null,
      verified_by: null,
      // The clock new-rider grace runs on. runner_set_status stamps this on a
      // real first shift; seeded riders get it from the day they were approved.
      first_online_at: iso(r.joined + (r.verified ? 2 * DAY : 0)),
      created_at: iso(r.joined),
      updated_at: iso(r.joined),
      ...(hasRunnerCommission ? (RUNNER_COMMISSION[i] ?? {}) : {}),
    })),
  );
  const runnerState = (i) => (i <= 2 ? 'on_delivery' : i <= 6 ? 'online' : 'offline');
  await insert(
    'runner_status',
    RUNNERS.map((r, i) => ({
      user_id: r.id,
      status: runnerState(i),
      online_since: i <= 6 ? iso(todayStart + between(6, 9) * HOUR) : null,
      last_seen_at: iso(
        i <= 6 ? NOW - between(5, 50) * SEC : i === 9 ? NOW - 6 * DAY : NOW - between(2, 9) * HOUR,
      ),
    })),
  );
  const locations = [];
  RUNNERS.forEach((r, i) => {
    const base = VILLAGE_XY[r.village];
    const n = i <= 6 ? 6 : 2;
    for (let k = n - 1; k >= 0; k--) {
      const t =
        i <= 6
          ? NOW - k * 20 * SEC - between(5, 15) * SEC
          : i === 9
            ? NOW - 6 * DAY - k * HOUR
            : NOW - between(2, 9) * HOUR - k * 10 * MIN;
      locations.push({
        user_id: r.id,
        location: wkt(jitter(base, 600)),
        heading: between(0, 359),
        speed: i <= 2 ? between(4, 12) : i <= 6 ? between(0, 3) : 0,
        accuracy: between(5, 25),
        recorded_at: iso(t),
      });
    }
  });
  await insert('runner_locations', locations);
  console.log(
    `✓ ${RUNNERS.length} runners (4 online, 3 on delivery, 2 offline, 1 to be suspended), ${locations.length} location pings`,
  );
  if (hasRunnerCommission)
    console.log(
      `  commission: 8 on the platform default, ${RUNNERS[5].name} on a 5% override, ${RUNNERS[8].name} exempt`,
    );

  // ---- 2b. runner bank accounts (8 verified; one rider has none, one only an unverified account) ----
  const RUNNER_BANK_CODES = {
    'Access Bank': '044',
    GTBank: '058',
    'Zenith Bank': '057',
    'First Bank': '011',
    UBA: '033',
    OPay: '999992',
    Moniepoint: '50515',
    Kuda: '50211',
  };
  const runnerBankRows = [];
  RUNNERS.forEach((r) => {
    if (r.bank === 'none') return;
    const bank = pick(BANKS);
    const at = r.joined + between(1, 6) * DAY;
    if (r.bank !== 'unverified') {
      runnerBankRows.push({
        runner_id: r.id,
        bank_code: RUNNER_BANK_CODES[bank],
        bank_name: bank,
        account_number: String(between(1000000000, 2147483647)),
        account_name: r.name.toUpperCase(),
        verified: true,
        verified_at: iso(at),
        is_default: true,
        provider_raw: { provider: 'paystack', resolved_at: iso(at) },
        created_at: iso(at),
        _runner: r,
      });
    }
    if (r.bank === 'unverified' || r.bank === 'both') {
      const other = pick(BANKS);
      runnerBankRows.push({
        runner_id: r.id,
        bank_code: RUNNER_BANK_CODES[other],
        bank_name: other,
        account_number: String(between(1000000000, 2147483647)),
        account_name: r.name.toUpperCase(),
        verified: false,
        verified_at: null,
        is_default: r.bank === 'unverified',
        provider_raw: null,
        created_at: iso(NOW - between(1, 5) * DAY),
        _runner: r,
      });
    }
  });
  const insertedRunnerBanks = await insert(
    'runner_bank_accounts',
    runnerBankRows.map(({ _runner, ...b }) => b),
    { returning: true, select: 'id,runner_id,verified,bank_name,account_number,account_name' },
  );
  insertedRunnerBanks.forEach((row, i) => {
    runnerBankRows[i].id = row.id;
    if (row.verified) runnerBankRows[i]._runner.bankAccount = row;
  });
  console.log(
    `✓ ${insertedRunnerBanks.length} runner bank accounts (${insertedRunnerBanks.filter((b) => b.verified).length} verified, 1 rider with none, 1 with only an unverified one)`,
  );

  // ---- 3. vendors + catalogue ---------------------------------------------------
  const vendorRows = await insert(
    'vendors',
    VENDORS.map((v, i) => {
      const market = marketByName[v.market];
      const village = MARKET_VILLAGE[v.market];
      v.xy = jitter(VILLAGE_XY[village], 350);
      v.village = village;
      v.kyc = VENDOR_KYC[i] ?? 'approved';
      v.verified = v.kyc === 'approved'; // approved_by_rpc / submitted / changes_requested / not_started start unverified
      v.createdAt = NOW - between(20, 70) * DAY;
      v.opensHour = v.category === 'food' ? 8 : 7;
      v.closesHour = v.category === 'pharmacy' ? 22 : 20;
      const prefs =
        i === DEMO_VENDOR
          ? { accent: 'palm', theme: 'system', shop_display_name: "Obinna's Grill" }
          : i === 0
            ? { accent: 'uhie', theme: 'light' }
            : i === 5
              ? { theme: 'dark', compact_tables: true }
              : {};
      return {
        owner_id: v.ownerId,
        name: v.name,
        slug: v.slug,
        tagline: v.tagline,
        category: v.category,
        market_id: market.id,
        village_id: villageId[village],
        location: wkt(v.xy),
        phone: v.ownerPhone,
        status: v.status,
        commission_pct: v.commission ?? null,
        is_verified: v.verified,
        verified_at: v.verified ? iso(v.createdAt + between(1, 4) * DAY) : null,
        is_featured: v.featured,
        // F11: a stall has no minimum basket unless somebody chooses one.
        min_order_kobo: 0,
        preferences: prefs,
        display_name: prefs.shop_display_name ?? null,
        opens_at: `${String(v.opensHour).padStart(2, '0')}:00`,
        closes_at: `${v.closesHour}:00`,
        created_at: iso(v.createdAt),
      };
    }),
    { returning: true, select: 'id,name' },
  );
  vendorRows.forEach((row, i) => (VENDORS[i].id = row.id));

  const menuRows = await insert(
    'menu_items',
    VENDORS.flatMap((v) =>
      (v.menu ?? []).map((m, j) => ({
        vendor_id: v.id,
        name: m.name,
        section: m.section,
        price_kobo: m.price_kobo,
        is_available: !(v.slug === 'uche-suya-spot' && j === 4),
        is_popular: !!m.is_popular,
        is_spicy: !!m.is_spicy,
        is_new: !!m.is_new,
        display_order: j,
      })),
    ),
    { returning: true, select: 'id,vendor_id,name,price_kobo' },
  );
  const invRows = await insert(
    'inventory_items',
    VENDORS.flatMap((v) =>
      (v.inventory ?? []).map((it) => ({
        vendor_id: v.id,
        name: it.name,
        unit: it.unit,
        price_kobo: it.price_kobo,
        stock_qty: it.stock_qty,
        low_stock_threshold: 5,
        is_available: it.stock_qty > 0,
        category_tag: it.category_tag,
      })),
    ),
    { returning: true, select: 'id,vendor_id,name,price_kobo,unit,stock_qty' },
  );
  await insert(
    'inventory_events',
    invRows
      .filter((r) => r.stock_qty > 0)
      .map((r) => ({
        item_id: r.id,
        type: 'restock',
        qty_delta: r.stock_qty,
        qty_after: r.stock_qty,
        note: 'Opening stock',
        actor_id: VENDORS.find((v) => v.id === r.vendor_id).ownerId,
        created_at: iso(NOW - between(3, 20) * DAY),
      })),
  );
  const catalogue = {};
  for (const m of menuRows)
    (catalogue[m.vendor_id] ??= []).push({ ...m, source_type: 'menu_item' });
  for (const it of invRows)
    (catalogue[it.vendor_id] ??= []).push({ ...it, source_type: 'inventory_item' });
  console.log(
    `✓ ${VENDORS.length} vendors, ${menuRows.length} menu items, ${invRows.length} inventory items`,
  );

  // ---- 3b. vendor bank accounts (8 verified through "bank-resolve"; the demo vendor also keeps an unverified legacy one) ----
  const BANK_CODES = {
    'Access Bank': '044',
    GTBank: '058',
    'Zenith Bank': '057',
    'First Bank': '011',
    UBA: '033',
    OPay: '999992',
    Moniepoint: '50515',
    Kuda: '50211',
  };
  const bankRows = [];
  VENDORS.forEach((v, i) => {
    if (![0, 1, 2, 3, 5, 6, 7, 9].includes(i)) return;
    const bank = pick(BANKS);
    bankRows.push({
      vendor_id: v.id,
      bank_code: BANK_CODES[bank],
      bank_name: bank,
      account_number: String(between(1000000000, 2147483647)),
      account_name: v.owner.toUpperCase(),
      verified: true,
      verified_at: iso(v.createdAt + between(1, 5) * DAY),
      is_default: true,
      provider_raw: { provider: 'paystack', resolved_at: iso(v.createdAt + between(1, 5) * DAY) },
      created_at: iso(v.createdAt + between(1, 5) * DAY),
      _vendor: v,
    });
  });
  bankRows.push({
    vendor_id: VENDORS[DEMO_VENDOR].id,
    bank_code: null,
    bank_name: 'First Bank',
    account_number: String(between(1000000000, 2147483647)),
    account_name: VENDORS[DEMO_VENDOR].owner,
    verified: false,
    verified_at: null,
    is_default: false,
    provider_raw: { source: 'legacy_vendors_columns' },
    created_at: iso(VENDORS[DEMO_VENDOR].createdAt),
    _vendor: VENDORS[DEMO_VENDOR],
  });
  const insertedBanks = await insert(
    'vendor_bank_accounts',
    bankRows.map(({ _vendor, ...r }) => r),
    { returning: true, select: 'id,vendor_id,verified,bank_name,account_number,account_name' },
  );
  insertedBanks.forEach((row, i) => {
    bankRows[i].id = row.id;
    if (row.verified) bankRows[i]._vendor.bankAccount = row;
  });
  console.log(
    `✓ ${insertedBanks.length} vendor bank accounts (${insertedBanks.filter((b) => b.verified).length} verified)`,
  );

  // ---- 4. orders ----------------------------------------------------------------
  const orders = []; // each: row fields + _children
  const txs = []; // { wallet_id, type, direction, amount_kobo, _ts, related_*: ..., note, _intentKey }
  const intents = []; // { _key, ...row }
  const paymentEvents = []; // { _intentKey, ... }
  const orderCustomers = CUSTOMERS.slice(0, 30);
  const activeRunners = (placedAt) =>
    (placedAt < NOW - 20 * DAY ? RUNNERS : RUNNERS.slice(0, 9)).filter((r) => r.joined <= placedAt);
  const profileOf = (r) => RUNNER_PROFILE[RUNNERS.indexOf(r)] ?? RUNNER_PROFILE[0];

  /**
   * Who carries this job. Not `pick()`: a random draw over ~210 trips has a
   * standard deviation of about six per rider, which is enough to push the
   * busiest rider under the 50-trip platinum floor on one run and over it on
   * the next. A demo that is platinum on Tuesday and gold on Wednesday teaches
   * nobody anything, so this hands each order to whichever eligible rider is
   * furthest below their intended share: deterministic, and the proportions
   * come out exactly as `RUNNER_PROFILE.share` says.
   */
  const runnerTally = RUNNERS.map(() => 0);
  let runnerDraws = 0;
  function pickRunner(placedAt) {
    const pool = activeRunners(placedAt).filter((r) => profileOf(r).share > 0);
    if (pool.length === 0) return pick(activeRunners(placedAt));
    const totalShare = pool.reduce((s, r) => s + profileOf(r).share, 0);
    let best = pool[0],
      bestDeficit = -Infinity;
    for (const r of pool) {
      const i = RUNNERS.indexOf(r);
      const deficit = (profileOf(r).share / totalShare) * (runnerDraws + 1) - runnerTally[i];
      if (deficit > bestDeficit) {
        bestDeficit = deficit;
        best = r;
      }
    }
    runnerTally[RUNNERS.indexOf(best)] += 1;
    runnerDraws += 1;
    return best;
  }

  /**
   * Who was offered a job and did not take it. Scheduled the same way and for
   * the same reason: acceptance rate is 25 of the 100 score points, so the
   * riders who turn work down have to be the riders whose profile says they
   * turn work down, not whoever `shuffle()` happened to put first.
   *
   * The weight is the number of refusals each rider's target acceptance rate
   * implies for their share of the trips: at 32 % acceptance you refuse two
   * jobs for every one you take, at 96 % you refuse one in twenty-four.
   */
  const refusalWeight = RUNNER_PROFILE.map((p) => p.share * (1 / Math.max(p.accept, 0.05) - 1));
  const refusalTally = RUNNERS.map(() => 0);
  let refusalDraws = 0;
  function pickRefusers(placedAt, n, skip) {
    const skipIds = new Set(skip.filter(Boolean).map((r) => r.id));
    const pool = activeRunners(placedAt).filter(
      (r) => !skipIds.has(r.id) && refusalWeight[RUNNERS.indexOf(r)] > 0,
    );
    const out = [];
    for (let k = 0; k < n && out.length < pool.length; k++) {
      const totalW = pool.reduce((s, r) => s + refusalWeight[RUNNERS.indexOf(r)], 0);
      let best = null,
        bestDeficit = -Infinity;
      for (const r of pool) {
        if (out.includes(r)) continue;
        const i = RUNNERS.indexOf(r);
        const deficit = (refusalWeight[i] / totalW) * (refusalDraws + 1) - refusalTally[i];
        if (deficit > bestDeficit) {
          bestDeficit = deficit;
          best = r;
        }
      }
      if (!best) break;
      refusalTally[RUNNERS.indexOf(best)] += 1;
      refusalDraws += 1;
      out.push(best);
    }
    return out;
  }
  const TERMINAL = [
    'delivered',
    'cancelled_by_customer',
    'cancelled_by_vendor',
    'cancelled_by_admin',
    'failed_no_runner',
  ];
  let intentSeq = 1000;

  // Pricing follows the server engine (public.quote_order_pricing) and reads
  // the same admin_settings keys rather than repeating its constants here.
  //
  // Two deliberate differences, both demo-only:
  //   * the seed prices from a jittered *road* distance, while the engine
  //     measures crow-flies with PostGIS, so a re-quote of a seeded order comes
  //     out slightly lower. `pnpm pricing:verify` reports that gap.
  //   * seeded fees are rounded to the nearest naira hundred so the demo reads
  //     like a price list rather than a calculator.
  // The runner's share is not an approximation: it is the engine's own policy
  // (round(delivery_fee x pricing.runner_fee_pct_of_delivery / 100)) applied to
  // the fee actually stored on the order, and `pnpm pricing:verify` checks every row.
  function deliveryFee(distance) {
    const raw =
      priced('pricing.base_delivery_fee_kobo', 60000) +
      Math.round((distance / 1000) * priced('pricing.per_km_kobo', 15000));
    const clamped = Math.min(
      priced('pricing.max_delivery_fee_kobo', 350000),
      Math.max(priced('pricing.min_delivery_fee_kobo', 60000), raw),
    );
    return Math.round(clamped / 10000) * 10000;
  }
  const runnerFee = (deliveryKobo) =>
    Math.round(
      (deliveryKobo *
        Math.min(Math.max(priced('pricing.runner_fee_pct_of_delivery', 100), 0), 100)) /
        100,
    );
  const serviceFee = (subtotal) =>
    Math.min(
      Math.round((subtotal * priced('pricing.service_fee_pct', 2.5)) / 100),
      priced('pricing.service_fee_max_kobo', 30000),
    );

  /**
   * Build one order with a coherent trail. `status` is the final status;
   * `stage` (for customer cancels) is where it was cancelled; `live` orders
   * stop at `status` with timestamps relative to now.
   */
  function makeOrder({
    placedAt,
    status,
    type = 'vendor_order',
    stage,
    customer,
    vendor,
    runner,
    paidWith,
    errand,
    diaspora,
    dispatchStyle,
    offeredPending,
  }) {
    customer ??= pick(orderCustomers);
    const isErrand = type === 'custom_errand';
    vendor ??= isErrand
      ? null
      : pick(VENDORS.filter((v) => v.status === 'open' || v.status === 'closed'));
    const dropXY = jitter(VILLAGE_XY[customer.village], 500);
    const pickupXY = isErrand
      ? jitter(VILLAGE_XY[MARKET_VILLAGE[pick(Object.keys(MARKET_VILLAGE))]], 200)
      : vendor.xy;
    const distance = Math.max(300, distanceM(pickupXY, dropXY) + between(100, 900));
    const needsRunner = [
      'delivered',
      'runner_accepted',
      'picked_up',
      'en_route',
      'disputed',
      'runner_abandoned',
    ].includes(status);
    runner ??= needsRunner ? pickRunner(placedAt) : null;
    const prof = runner ? profileOf(runner) : RUNNER_PROFILE[0];

    // lines
    const lines = [];
    let subtotal = 0;
    if (isErrand) {
      errand ??= pick(ERRANDS);
      subtotal = errand.budget * 100;
      lines.push({
        source_type: 'custom',
        source_id: null,
        name: errand.d,
        qty: 1,
        unit: null,
        unit_price_kobo: subtotal,
        subtotal_kobo: subtotal,
        notes: 'Budget estimate',
      });
    } else {
      const items = shuffle(catalogue[vendor.id]).slice(0, between(1, 3));
      for (const it of items) {
        const qty = between(1, 2);
        lines.push({
          source_type: it.source_type,
          source_id: it.id,
          name: it.name,
          qty,
          unit: it.unit ?? null,
          unit_price_kobo: it.price_kobo,
          subtotal_kobo: it.price_kobo * qty,
          notes: chance(0.15)
            ? pick(['No pepper', 'Extra sauce', 'Call on arrival', 'Well done'])
            : null,
        });
        subtotal += it.price_kobo * qty;
      }
    }
    const delivery = deliveryFee(distance);
    const service = isErrand
      ? priced('pricing.custom_errand_service_fee_kobo', 50000)
      : serviceFee(subtotal);
    const tip = status === 'delivered' && chance(0.22) ? pick([20000, 30000, 50000, 100000]) : 0;
    const total = subtotal + delivery + service + tip;

    // timeline (minutes after placedAt)
    const tAccept = between(2, 6),
      tPrep = tAccept + 1,
      tReady = tPrep + between(7, 16);
    const tOffer = tReady + 0.5,
      tRunnerAcc = tOffer + between(3, 14) / 60 + 0.1,
      tPick = tRunnerAcc + between(4, 10),
      tRoute = tPick + 0.5,
      tDeliv = tRoute + between(8, 22);
    const T = (m) => placedAt + Math.round(m * MIN);
    const ev = [];
    const push = (typ, m, actor, payload = null) =>
      ev.push({ type: typ, actor_id: actor, payload, created_at: iso(T(m)), _t: T(m) });
    const vendorActor = vendor?.ownerId ?? null;
    const row = {
      type,
      status,
      customer_id: customer.id,
      vendor_id: vendor?.id ?? null,
      runner_id: runner?.id ?? null,
      pickup_location: wkt(pickupXY),
      dropoff_location: wkt(dropXY),
      delivery_village_id: villageId[customer.village],
      dropoff_address_line1: `${between(2, 48)} ${pick(STREETS)}`,
      dropoff_address_line2: chance(0.3)
        ? pick([
            'Opposite the church',
            'Beside Eke market gate',
            'Blue gate',
            'Behind the filling station',
          ])
        : null,
      dropoff_label: pick(DROPOFF_LABELS),
      distance_meters: distance,
      subtotal_kobo: subtotal,
      delivery_fee_kobo: delivery,
      service_fee_kobo: service,
      tip_kobo: tip,
      total_kobo: total,
      currency: 'NGN',
      ...(hasRunnerFee ? { runner_fee_kobo: runnerFee(delivery) } : {}),
      pickup_code: String(between(1000, 9999)),
      notes_for_runner: chance(0.2)
        ? pick([
            'Call when you reach the gate',
            'Dogs in the compound, wait outside',
            'Ask for Mama Nkechi',
          ])
        : null,
      notes_for_vendor:
        !isErrand && chance(0.2)
          ? pick(['Less pepper please', 'Pack the soup separately', 'No onions'])
          : null,
      placed_at: iso(placedAt),
      created_at: iso(placedAt),
      accepted_at: null,
      ready_at: null,
      picked_up_at: null,
      delivered_at: null,
      cancelled_at: null,
      cancel_reason: null,
      eta_minutes: null,
    };
    push('created', 0, customer.id, { total_kobo: total, items: lines.length });

    const dispatch = { attempts: [], offers: [] }; // built when the order reaches dispatch
    function buildDispatch(readyMin, outcome) {
      // outcome: 'accepted' | 'failed' | 'stuck' | 'offered'
      const pendingIds = new Set((offeredPending ?? []).map((r) => r.id));
      const refusers = (n) =>
        pickRefusers(placedAt, n, [runner, ...(offeredPending ?? [])]).filter(
          (r) => !pendingIds.has(r.id),
        );
      let attempt = 1,
        m = readyMin + 0.3;
      /**
       * `st` may be 'refuse', in which case the rider's own profile decides
       * whether they said no or simply never answered. A rider who answers
       * their phone declines; a rider who does not, times out — and only the
       * timeout costs them, which is the whole point of design §5.4.
       */
      const offer = (r, st, attemptNo, radius, offeredMin) => {
        const p = profileOf(r);
        if (st === 'refuse') st = chance(0.3 + p.accept * 0.6) ? 'declined' : 'expired';
        // a still-pending offer is one made seconds ago that expires seconds from now
        const offeredAt = st === 'pending' ? NOW - between(3, 7) * SEC : T(offeredMin);
        const expires = st === 'pending' ? NOW + between(8, 12) * SEC : offeredAt + 15 * SEC;
        // A conscientious rider says why, and says it fast. Under five seconds
        // with a reason and the decline leaves their acceptance rate alone.
        const quick = st === 'declined' && chance(p.accept);
        const ms =
          st === 'pending' || st === 'expired'
            ? null
            : quick
              ? between(1400, 4600)
              : between(6000, 14000);
        const responded =
          st === 'pending' ? null : st === 'expired' ? expires : offeredAt + (ms ?? 0);
        dispatch.offers.push({
          runner_id: r.id,
          status: st,
          attempt_number: attemptNo,
          radius_km: radius,
          distance_meters: between(300, radius * 1000),
          offered_at: iso(offeredAt),
          responded_at: responded ? iso(responded) : null,
          expires_at: iso(expires),
          decline_reason: quick ? pick(DECLINE_REASONS) : null,
          responded_within_ms: ms,
        });
        return (responded ?? expires) - placedAt;
      };
      // One row per attempt, stamped at the attempt's START (like dispatch-order);
      // offers are linked to it by dispatch_event_id after insert (see step 4).
      const attemptRow = (attemptNo, radius, candidates, out, winner, mStart, mEnd) =>
        dispatch.attempts.push({
          attempt_number: attemptNo,
          radius_km: radius,
          candidates_count: candidates,
          outcome: out,
          winner_runner_id: winner ?? null,
          duration_ms: Math.round((mEnd - mStart) * MIN),
          created_at: iso(T(mStart)),
        });
      if (outcome === 'accepted' || outcome === 'offered') {
        const twoAttempts = outcome === 'accepted' && chance(0.12);
        if (twoAttempts) {
          const decliners = refusers(2);
          const a1 = m;
          for (const d of decliners) m = offer(d, 'refuse', 1, 3, m) / MIN + 0.05;
          attemptRow(1, 3, decliners.length, 'all_declined', null, a1, m);
          attempt = 2;
        }
        const radius = attempt === 1 ? 3 : 5;
        const aStart = m;
        const pre = refusers(chance(0.45) ? 1 : 0);
        for (const d of pre) m = offer(d, 'refuse', attempt, radius, m) / MIN + 0.05;
        if (outcome === 'accepted') {
          m = offer(runner, 'accepted', attempt, radius, m) / MIN;
          attemptRow(attempt, radius, pre.length + 1, 'accepted', runner.id, aStart, m);
          return m;
        }
        // offered: one declined, then pending offers still open
        for (const r of offeredPending) offer(r, 'pending', attempt, radius, m);
        attemptRow(
          attempt,
          radius,
          pre.length + offeredPending.length,
          'searching',
          null,
          aStart,
          m,
        );
        return m;
      }
      if (outcome === 'stuck') {
        attemptRow(1, 3, 0, 'no_candidates', null, m, m + 0.1);
        return m + 0.1;
      }
      // failed: three widening attempts, nobody around, then the terminal row
      const withOffers = chance(0.5);
      if (withOffers) {
        const f1 = m;
        for (const d of refusers(2)) m = offer(d, 'expired', 1, 3, m) / MIN + 0.05;
        attemptRow(1, 3, 2, 'all_expired', null, f1, m);
      } else {
        attemptRow(1, 3, 0, 'no_candidates', null, m, m + 0.2);
        m += 0.2;
      }
      attemptRow(2, 5, 0, 'no_candidates', null, m, m + 0.3);
      m += 0.3;
      attemptRow(3, 8, 0, 'no_candidates', null, m, m + 0.3);
      m += 0.3;
      attemptRow(3, 8, 0, 'exhausted', null, m, m + 0.05);
      m += 0.05;
      return m;
    }

    const vendorSteps = (upTo) => {
      if (isErrand) {
        if (upTo >= 3) {
          push('ready_for_pickup', 0.2, null, { auto: true });
          row.ready_at = iso(T(0.2));
        }
        return 0.2;
      }
      if (upTo >= 1) {
        push('vendor_accepted', tAccept, vendorActor);
        row.accepted_at = iso(T(tAccept));
      }
      if (upTo >= 2) push('preparing_started', tPrep, vendorActor);
      if (upTo >= 3) {
        push('ready_for_pickup', tReady, vendorActor, { pickup_code: row.pickup_code });
        row.ready_at = iso(T(tReady));
      }
      return tReady;
    };
    const runnerSteps = (upTo, fromMin) => {
      const acc = isErrand ? fromMin + between(3, 14) / 60 : Math.max(tRunnerAcc, fromMin + 0.05);
      const pk = acc + between(4, 10),
        rt = pk + 0.5,
        dl = rt + between(8, 22);
      push('runner_offered', Math.max(fromMin - 0.25, 0.1), null, {
        attempt: dispatch.attempts.length || 1,
      });
      if (upTo >= 1) {
        push('runner_accepted', acc, runner.id, { runner_id: runner.id });
        row.accepted_at ??= iso(T(acc));
      }
      if (upTo >= 2) {
        push('picked_up', pk, runner.id, { pickup_code_ok: true });
        row.picked_up_at = iso(T(pk));
      }
      // The ETA the rider quotes setting off is what on-time is measured
      // against — orders.eta_minutes is cleared on delivery, so the en_route
      // event is the only surviving record of the promise. Quoting against the
      // ride they are actually about to have is how each rider's on-time rate
      // comes out where their profile says it should.
      const ride = dl - rt;
      const quoted = chance(prof.ontime)
        ? Math.ceil(ride) + between(1, 5)
        : Math.max(3, Math.floor(ride) - between(2, 7));
      if (upTo >= 3) {
        push('en_route', rt, runner.id, { eta_minutes: quoted });
        row.eta_minutes = quoted;
      }
      if (upTo >= 4) {
        // ~40 % carry a proof-of-delivery path, shaped exactly as
        // runner_confirm_delivery writes it (<runner_id>/…). DB rows only — no
        // bytes are uploaded to the runner-media bucket, so a signed URL for one
        // of these correctly answers "Object not found".
        const proof = chance(0.4) ? `${runner.id}/proof/delivery-${orders.length}.jpg` : null;
        push('delivered', dl, runner.id, { photo: proof });
        row.delivery_photo_path = proof;
        row.delivered_at = iso(T(dl));
        row.eta_minutes = null;
      }
      return { acc, pk, rt, dl };
    };

    let refundPct = 0,
      refundNote = null,
      refundAt = null,
      cancelActor = null;
    const finalBy = (m) => {
      row.updated_at = iso(T(m));
    };

    switch (status) {
      case 'delivered':
      case 'disputed': {
        const ready = vendorSteps(3);
        const m = buildDispatch(ready, 'accepted');
        const t = runnerSteps(4, m);
        finalBy(t.dl);
        break;
      }
      // Accepted, picked up, then handed to support. Never delivered, so nobody
      // is credited — which is exactly what runner_report_problem does today.
      case 'runner_abandoned': {
        const ready = vendorSteps(3);
        const m = buildDispatch(ready, 'accepted');
        const t = runnerSteps(2, m);
        const mBail = t.pk + between(3, 16);
        push('disputed', mBail, runner.id, {
          by: 'runner',
          note: pick(RUNNER_BAIL_REASONS),
          previous_status: 'picked_up',
        });
        row.status = 'disputed';
        finalBy(mBail);
        break;
      }
      case 'cancelled_by_customer': {
        const st =
          stage ??
          pick([
            'created',
            'vendor_pending',
            'vendor_accepted',
            'vendor_accepted',
            'preparing',
            'ready_for_pickup',
          ]);
        const upTo = {
          created: 0,
          vendor_pending: 0,
          vendor_accepted: 1,
          preparing: 2,
          ready_for_pickup: 3,
        }[st];
        const last = upTo === 0 ? 0 : vendorSteps(upTo);
        const mCancel =
          upTo === 0
            ? between(1, 4)
            : upTo === 1
              ? tAccept + between(1, 5)
              : upTo === 2
                ? tPrep + between(1, 5)
                : last + between(1, 6);
        const reason = pick(CANCEL_REASONS);
        push('cancelled_by_customer', mCancel, customer.id, { reason, stage: st });
        row.cancelled_at = iso(T(mCancel));
        row.cancel_reason = reason;
        refundPct = Number(refundPolicy[st] ?? 100);
        refundNote = `Cancelled at ${st.replace(/_/g, ' ')} — ${refundPct}% refund`;
        refundAt = T(mCancel + 1);
        cancelActor = customer.id;
        finalBy(mCancel);
        break;
      }
      case 'cancelled_by_vendor': {
        const mDecl = between(3, 7),
          reason = pick(VENDOR_DECLINE_REASONS);
        push('vendor_declined', mDecl, vendorActor, { reason });
        push('cancelled_by_vendor', mDecl + 0.05, vendorActor, { reason });
        row.cancelled_at = iso(T(mDecl));
        row.cancel_reason = reason;
        refundPct = 100;
        refundNote = 'Vendor declined — full refund';
        refundAt = T(mDecl + 1);
        finalBy(mDecl);
        break;
      }
      case 'cancelled_by_admin': {
        const last = vendorSteps(2);
        const mCancel = last + between(2, 8),
          reason = pick(['Vendor unreachable', 'Duplicate order', 'Customer complaint — refunded']);
        push('cancelled_by_admin', mCancel, demoAdminId, {
          reason,
          refund_pct: 100,
          previous_status: 'preparing',
        });
        row.cancelled_at = iso(T(mCancel));
        row.cancel_reason = reason;
        refundPct = 100;
        refundNote = reason;
        refundAt = T(mCancel + 0.5);
        cancelActor = demoAdminId;
        finalBy(mCancel);
        break;
      }
      case 'failed_no_runner': {
        const ready = vendorSteps(3);
        push('runner_offered', ready + 0.3, null, { attempt: 1 });
        const m = buildDispatch(ready, 'failed');
        push('failed_no_runner', m + 0.1, null, {
          attempts: 3,
          elapsed_ms: Math.round((m - ready) * MIN),
        });
        row.cancelled_at = iso(T(m + 0.1));
        row.cancel_reason = 'No runner accepted within radius expansion';
        refundPct = 100;
        refundNote = 'No runner found — full refund';
        refundAt = T(m + 1.5);
        finalBy(m + 0.1);
        break;
      }
      // ---- live states (timestamps relative to now) ----
      case 'vendor_pending':
        finalBy(0);
        break;
      case 'preparing':
        finalBy(vendorSteps(2) - tReady + tPrep);
        break;
      case 'ready_for_pickup': {
        const ready = vendorSteps(3);
        const m = buildDispatch(ready, 'stuck');
        push('runner_offered', ready + 0.3, null, { attempt: 1 });
        finalBy(m);
        break;
      }
      case 'runner_offered': {
        const ready = vendorSteps(3);
        const m = buildDispatch(ready, 'offered');
        push('runner_offered', m, null, { attempt: 1, pending: offeredPending.length });
        finalBy(m);
        break;
      }
      case 'runner_accepted': {
        const ready = vendorSteps(3);
        const m = buildDispatch(ready, 'accepted');
        const t = runnerSteps(1, m);
        row.eta_minutes = between(6, 14);
        finalBy(t.acc);
        break;
      }
      case 'picked_up': {
        const ready = vendorSteps(3);
        const m = buildDispatch(ready, 'accepted');
        const t = runnerSteps(2, m);
        row.eta_minutes = between(5, 12);
        finalBy(t.pk);
        break;
      }
      case 'en_route': {
        const ready = vendorSteps(3);
        const m = buildDispatch(ready, 'accepted');
        const t = runnerSteps(3, m);
        finalBy(t.rt);
        break;
      }
      default:
        throw new Error(`unhandled status ${status}`);
    }
    if (status === 'vendor_pending') row.status = 'vendor_pending';

    // ---- money ----
    paidWith ??= diaspora ? 'stripe' : chance(0.25) ? 'paystack' : 'wallet';
    const key = `pay-${orders.length}`;
    if (paidWith !== 'wallet') {
      const ref =
        paidWith === 'stripe'
          ? `pi_3Q${between(100000, 999999)}${intentSeq++}`
          : `T${between(100000000, 999999999)}${intentSeq++}`;
      const currency = diaspora?.currency ?? 'NGN';
      const amountMinor = diaspora ? Math.round((total / 100 / diaspora.fx) * 100) : total;
      const settled = placedAt < NOW - 2 * DAY;
      intents.push({
        _key: key,
        provider: paidWith,
        external_ref: ref,
        user_id: customer.id,
        amount_minor: amountMinor,
        currency,
        status: settled ? 'settled' : 'captured',
        purpose: diaspora ? 'diaspora_order' : 'order_payment',
        raw_metadata: {
          channel: paidWith === 'stripe' ? 'card' : pick(['card', 'bank_transfer', 'ussd']),
          ...(diaspora ? { payer_country: diaspora.country, fx_rate: diaspora.fx } : {}),
        },
        authorized_at: iso(placedAt - 50 * SEC),
        captured_at: iso(placedAt - 40 * SEC),
        settled_at: settled ? iso(placedAt + DAY) : null,
        created_at: iso(placedAt - 60 * SEC),
        updated_at: iso(settled ? placedAt + DAY : placedAt - 40 * SEC),
        _orderIndex: orders.length,
      });
      paymentEvents.push({
        _intentKey: key,
        type: 'webhook_received',
        from_status: 'pending',
        to_status: 'authorized',
        raw_payload: {
          event: paidWith === 'stripe' ? 'payment_intent.succeeded' : 'charge.success',
          reference: ref,
        },
        created_at: iso(placedAt - 50 * SEC),
      });
      paymentEvents.push({
        _intentKey: key,
        type: 'status_changed',
        from_status: 'authorized',
        to_status: 'captured',
        raw_payload: { amount: amountMinor, currency },
        created_at: iso(placedAt - 40 * SEC),
      });
      if (settled)
        paymentEvents.push({
          _intentKey: key,
          type: 'status_changed',
          from_status: 'captured',
          to_status: 'settled',
          raw_payload: { settlement: 'daily batch' },
          created_at: iso(placedAt + DAY),
        });
    } else {
      // wallet-paid: the customer's wallet is debited (a top-up is inserted first when short — see step 6).
      // Provider-paid orders never touch the wallet, so admin_orders.paid_with reads the provider.
      txs.push({
        wallet_id: customer.id,
        type: 'spend',
        direction: '-',
        amount_kobo: total,
        _ts: placedAt,
        note: 'Order payment',
        _orderIndex: orders.length,
      });
    }
    if (status === 'delivered' || status === 'disputed') {
      const dAt = new Date(row.delivered_at).getTime();
      if (vendor) {
        const commission = vendor.commission ?? platformCommission;
        const net = Math.round(subtotal * (1 - commission / 100));
        txs.push({
          wallet_id: vendor.ownerId,
          type: 'earning',
          direction: '+',
          amount_kobo: net,
          _ts: dAt + 10 * SEC,
          note: `Order earnings (${commission}% commission)`,
          _orderIndex: orders.length,
        });
      }
      txs.push({
        wallet_id: runner.id,
        type: 'earning',
        direction: '+',
        amount_kobo: delivery,
        _ts: dAt + 12 * SEC,
        note: 'Delivery fee',
        _orderIndex: orders.length,
      });
      if (tip > 0)
        txs.push({
          wallet_id: runner.id,
          type: 'tip',
          direction: '+',
          amount_kobo: tip,
          _ts: dAt + 14 * SEC,
          note: `Tip from ${customer.name}`,
          _orderIndex: orders.length,
        });
    }
    if (refundPct > 0) {
      const amount = Math.round((total * refundPct) / 100);
      if (amount > 0) {
        txs.push({
          wallet_id: customer.id,
          type: 'refund',
          direction: '+',
          amount_kobo: amount,
          _ts: refundAt,
          note: refundNote,
          _orderIndex: orders.length,
          _actor: cancelActor === demoAdminId ? demoAdminId : null,
        });
        push(
          'refunded',
          (refundAt - placedAt) / MIN,
          cancelActor === demoAdminId ? demoAdminId : null,
          { amount_kobo: amount, pct: refundPct },
        );
      }
    }

    orders.push({
      ...row,
      _creationIndex: orders.length,
      _lines: lines,
      _events: ev,
      _dispatch: dispatch,
      _customer: customer,
      _vendor: vendor,
      _runner: runner,
      _errand: isErrand ? errand : null,
      _diaspora: diaspora ?? null,
      _tip: tip,
      _paidWith: paidWith,
    });
    return orders[orders.length - 1];
  }

  // history: 45 days back
  const specials = { admin: 3, failed: 3, errand: 8, diaspora: 4 };
  const DIASPORA_PAYERS = CUSTOMERS.slice(0, 4).map((c, i) => ({
    customer: c,
    country: ['GB', 'US', 'GB', 'US'][i],
    currency: ['GBP', 'USD', 'GBP', 'USD'][i],
    fx: [1450, 1120, 1450, 1120][i],
  }));
  for (let d = 45; d >= 1; d--) {
    // Busier inside the score window than outside it. Two reasons, and the
    // second is the honest one: a platform three weeks further along should
    // look busier than it did, and the grades only mean anything if there are
    // enough trips inside the rolling 30 days for the trip floors to bite —
    // platinum asks one rider for 50 of them.
    const n = d <= 30 ? between(8, 11) : between(4, 7);
    for (let i = 0; i < n; i++) {
      const hour = pick([8, 9, 10, 11, 12, 12, 13, 13, 14, 16, 17, 18, 18, 19, 19, 20, 21]);
      const placedAt = at(d, hour, between(0, 59));
      let status = 'delivered';
      const r = rnd();
      if (r > 0.72 && r <= 0.84) status = 'cancelled_by_customer';
      else if (r > 0.84 && r <= 0.89) status = 'cancelled_by_vendor';
      else if (r > 0.89 && r <= 0.905 && specials.admin > 0) {
        status = 'cancelled_by_admin';
        specials.admin--;
      } else if (r > 0.905 && r <= 0.92 && specials.failed > 0) {
        status = 'failed_no_runner';
        specials.failed--;
      }
      const wantErrand = specials.errand > 0 && chance(0.06);
      const wantDiaspora =
        !wantErrand && specials.diaspora > 0 && chance(0.04) && status === 'delivered';
      if (wantErrand) {
        specials.errand--;
        if (status === 'cancelled_by_vendor' || status === 'cancelled_by_admin')
          status = 'delivered'; // errands have no vendor
      }
      if (wantDiaspora) specials.diaspora--;
      const dia = wantDiaspora ? DIASPORA_PAYERS[3 - specials.diaspora] : undefined;
      // Pick the rider before the status, so a rider who bails on jobs can be
      // seen bailing on one. Completion rate is 25 of the 100 score points and
      // nothing in the seed used to exercise it.
      let assigned;
      if (status === 'delivered' && !wantDiaspora) {
        assigned = pickRunner(placedAt);
        if (chance(profileOf(assigned).bail)) status = 'runner_abandoned';
      }
      makeOrder({
        placedAt,
        status,
        runner: assigned,
        type: wantErrand ? 'custom_errand' : wantDiaspora ? 'diaspora' : 'vendor_order',
        customer: dia?.customer,
        diaspora: dia,
      });
    }
  }
  // the fraud-chain invitee's first (and only) order: cancelled 4 days ago
  makeOrder({
    placedAt: at(4, 13, 20),
    status: 'cancelled_by_customer',
    stage: 'vendor_accepted',
    customer: CUSTOMERS[30],
  });
  // two recent delivered orders that get disputed via RPC at the end
  const toDispute = [
    makeOrder({ placedAt: at(3, 19, 5), status: 'delivered' }),
    makeOrder({ placedAt: at(1, 12, 40), status: 'delivered' }),
  ];
  // one delivered order that gets a partial refund via RPC
  const toRefund = makeOrder({
    placedAt: at(2, 18, 15),
    status: 'delivered',
    paidWith: 'paystack',
  });
  // one order stuck in preparing for 70 minutes, cancelled by the QA admin via RPC at the end
  // (vendor_pending would be auto-declined by the every-minute cron before the RPC runs)
  const toAdminCancel = makeOrder({ placedAt: NOW - 70 * MIN, status: 'preparing' });

  // today, earlier: delivered orders in the last hours (time-aware: whenever the seed runs)
  const windowStart = Math.max(todayStart + 6 * HOUR, NOW - 6 * HOUR);
  const windowEnd = NOW - 80 * MIN; // a full trail takes up to ~75 minutes, so nothing lands in the future
  if (windowEnd - windowStart > 40 * MIN) {
    for (let i = 0; i < 6; i++)
      makeOrder({
        placedAt: windowStart + Math.floor(rnd() * (windowEnd - windowStart)),
        status: chance(0.85) ? 'delivered' : 'cancelled_by_customer',
      });
  }
  // today, live: every active state relative to now. placed_at is chosen so the
  // trail up to the current state fits before now (vendor accept ≤ 6 min, ready ≤ 23 min, pickup ≤ 10 min after).
  const live = [
    // both awaiting orders belong to the demo vendor and sit inside the 5-minute accept window
    // (the auto-decline cron runs every minute, so anything older would be gone before a screenshot)
    makeOrder({ placedAt: NOW - 1 * MIN, status: 'vendor_pending', vendor: VENDORS[DEMO_VENDOR] }),
    makeOrder({ placedAt: NOW - 2 * MIN, status: 'vendor_pending', vendor: VENDORS[DEMO_VENDOR] }),
    makeOrder({ placedAt: NOW - 12 * MIN, status: 'preparing', vendor: VENDORS[DEMO_VENDOR] }),
    makeOrder({ placedAt: NOW - 40 * MIN, status: 'ready_for_pickup' }), // stuck: ready 15 min ago, no runner
    makeOrder({
      placedAt: NOW - 28 * MIN,
      status: 'runner_offered',
      offeredPending: [RUNNERS[3], RUNNERS[4]],
    }), // 2 pending offers expiring in seconds
    makeOrder({ placedAt: NOW - 26 * MIN, status: 'runner_accepted', runner: RUNNERS[0] }),
    makeOrder({ placedAt: NOW - 36 * MIN, status: 'picked_up', runner: RUNNERS[1] }),
    makeOrder({
      placedAt: NOW - 44 * MIN,
      status: 'en_route',
      runner: RUNNERS[2],
      vendor: VENDORS[DEMO_VENDOR],
    }),
  ];
  // the stuck order must look stuck: ready 15 minutes ago
  live[3].ready_at = iso(NOW - 15 * MIN);
  live[3].updated_at = iso(NOW - 15 * MIN);

  orders.sort((a, b) => new Date(a.placed_at) - new Date(b.placed_at)); // refs (E1xxxx) then follow time
  const inserted = await insert('orders', orders, { returning: true, select: 'id,ref' });
  inserted.forEach((row, i) => {
    orders[i]._id = row.id;
    orders[i]._ref = row.ref;
  });
  // money/intent rows were tagged with the order's creation index; resolve after the sort
  const orderByCreation = new Map(orders.map((o) => [o._creationIndex, o]));
  const orderIdFor = (creationIndex) =>
    creationIndex === undefined ? null : (orderByCreation.get(creationIndex)?._id ?? null);
  console.log(`✓ ${inserted.length} orders`);

  // children -------------------------------------------------------------------
  const items = [],
    events = [],
    dispatchRows = [],
    offerRows = [],
    errandRows = [],
    diasporaRows = [],
    ratings = [],
    tips = [];
  for (const o of orders) {
    for (const l of o._lines) items.push({ order_id: o._id, ...l });
    for (const e of o._events)
      events.push({
        order_id: o._id,
        type: e.type,
        actor_id: e.actor_id,
        payload: e.payload,
        created_at: e.created_at,
      });
    for (const a of o._dispatch.attempts) dispatchRows.push({ order_id: o._id, ...a });
    for (const f of o._dispatch.offers) offerRows.push({ order_id: o._id, ...f });
    if (o._errand)
      errandRows.push({
        order_id: o._id,
        description: o._errand.d,
        budget_kobo: o._errand.budget * 100,
        reimbursement_kobo:
          o.status === 'delivered' ? o._errand.budget * 100 - between(0, 800) * 100 : null,
        created_at: o.placed_at,
      });
    if (o._diaspora)
      diasporaRows.push({
        order_id: o._id,
        payer_id: o._customer.id,
        payer_country: o._diaspora.country,
        payer_currency: o._diaspora.currency,
        payer_amount_minor: Math.round((o.total_kobo / 100 / o._diaspora.fx) * 100),
        fx_rate_snapshot: o._diaspora.fx,
        fx_source: 'wise',
        recipient_name: `${pick(FIRST)} ${pick(LAST)}`,
        recipient_phone: phone(),
        recipient_relationship: pick(['Mother', 'Brother', 'Aunt', 'Friend']),
        recipient_message: pick([
          'From London with love',
          'Enjoy, call me later',
          'For the weekend',
        ]),
        otp_delivered_at: o.delivered_at,
        created_at: o.placed_at,
      });
    if (o.status === 'delivered' && chance(0.6)) {
      const t = new Date(o.delivered_at).getTime() + between(5, 240) * MIN;
      ratings.push({
        order_id: o._id,
        rater_id: o._customer.id,
        rated_user_id: o._runner.id,
        rated_vendor_id: null,
        stars: pick(RUNNER_PROFILE[RUNNERS.indexOf(o._runner)]?.stars ?? [5, 4, 4]),
        tags: shuffle(RATING_TAGS.runner).slice(0, between(0, 2)),
        comment: pick(RATING_COMMENTS),
        created_at: iso(t),
      });
      if (o._vendor)
        ratings.push({
          order_id: o._id,
          rater_id: o._customer.id,
          rated_user_id: null,
          rated_vendor_id: o._vendor.id,
          stars: pick([5, 5, 4, 4, 4, 3, 2]),
          tags: shuffle(RATING_TAGS.vendor).slice(0, between(0, 2)),
          comment: pick(RATING_COMMENTS),
          created_at: iso(t + 5 * SEC),
        });
    }
    if (o._tip > 0)
      tips.push({
        order_id: o._id,
        from_user_id: o._customer.id,
        to_runner_id: o._runner.id,
        amount_kobo: o._tip,
        created_at: iso(new Date(o.delivered_at).getTime() + 2 * MIN),
      });
  }
  await insert('order_items', items);
  await insert('order_events', events);
  // attempts first (returning ids), then offers linked to their attempt by dispatch_event_id
  const dispatchInserted = await insert('dispatch_events', dispatchRows, {
    returning: true,
    select: 'id,order_id,attempt_number,outcome',
  });
  const attemptIdFor = new Map();
  for (const d of dispatchInserted) {
    const key = `${d.order_id}:${d.attempt_number}`;
    if (d.outcome !== 'exhausted' && !attemptIdFor.has(key)) attemptIdFor.set(key, d.id);
  }
  // runner_offers is unique on (order_id, runner_id), and the generated dispatch
  // can land the same rider on two attempts of one order. Real dispatch cannot:
  // find_dispatch_candidates excludes anyone who already declined or let an offer
  // expire on that order. So keep the earliest offer per rider and drop the rest,
  // which is what the live engine would have produced. Without this the seed is
  // RNG-dependent — it fails only when the dice repeat a rider, which is how it
  // got through every previous run and then died halfway through a --reset.
  const seenOffer = new Set();
  const dedupedOffers = offerRows.filter((f) => {
    const k = `${f.order_id}:${f.runner_id}`;
    if (seenOffer.has(k)) return false;
    seenOffer.add(k);
    return true;
  });
  if (dedupedOffers.length !== offerRows.length) {
    console.log(
      `  dropped ${offerRows.length - dedupedOffers.length} repeat offer(s) to the same rider on one order`,
    );
  }
  await insert(
    'runner_offers',
    dedupedOffers.map((f) => ({
      ...f,
      dispatch_event_id: attemptIdFor.get(`${f.order_id}:${f.attempt_number}`) ?? null,
    })),
  );
  await insert('custom_errand_details', errandRows);
  await insert('diaspora_orders', diasporaRows);
  await insert('ratings', ratings);
  await insert('tips', tips);
  console.log(
    `✓ ${items.length} items, ${events.length} events, ${dispatchRows.length} dispatch attempts, ${offerRows.length} offers, ${errandRows.length} errands, ${diasporaRows.length} diaspora, ${ratings.length} ratings, ${tips.length} tips`,
  );

  // ---- 5. referrals ---------------------------------------------------------------
  const referralCodes = CUSTOMERS.slice(0, 15).map((c) => ({
    code: `${c.name.split(' ')[0].toUpperCase()}${between(10, 99)}`,
    user_id: c.id,
    created_at: iso(c.joined + HOUR),
  }));
  await insert('referral_codes', referralCodes);
  const codeOf = (c) => referralCodes.find((r) => r.user_id === c.id).code;
  const firstOrderOf = (c) => orders.find((o) => o._customer.id === c.id) ?? null;
  const referrals = [];
  const credited = [];
  // credited ×12: referrers 0..4,6..9, invitees 12..23 with a delivered first order
  for (let k = 0; k < 12; k++) {
    const referrer = CUSTOMERS[[0, 1, 2, 3, 4, 6, 7, 8, 9][k % 9]],
      invitee = CUSTOMERS[12 + k];
    const fo =
      orders.find((o) => o._customer.id === invitee.id && o.status === 'delivered') ??
      firstOrderOf(invitee);
    const createdAt = fo
      ? new Date(fo.placed_at).getTime() - between(1, 10) * DAY
      : NOW - between(10, 40) * DAY;
    const rewardedAt = fo?.delivered_at
      ? new Date(fo.delivered_at).getTime() + 5 * MIN
      : createdAt + 2 * DAY;
    referrals.push({
      referrer_id: referrer.id,
      invitee_id: invitee.id,
      code_used: codeOf(referrer),
      invitee_first_order_id: fo?._id ?? null,
      status: 'credited',
      fraud_signals: [],
      rewarded_at: iso(rewardedAt),
      created_at: iso(createdAt),
      _referrer: referrer,
      _invitee: invitee,
      _rewardedAt: rewardedAt,
    });
  }
  // pending ×6: 3 with a first order (due), 3 without
  for (const [ri, ii] of [
    [0, 24],
    [1, 25],
    [2, 26],
    [3, 37],
    [4, 38],
    [6, 39],
  ]) {
    const invitee = CUSTOMERS[ii],
      fo = ii < 30 ? firstOrderOf(invitee) : null;
    const createdAt = fo
      ? new Date(fo.placed_at).getTime() - between(1, 5) * DAY
      : NOW - between(3, 20) * DAY;
    referrals.push({
      referrer_id: CUSTOMERS[ri].id,
      invitee_id: invitee.id,
      code_used: codeOf(CUSTOMERS[ri]),
      invitee_first_order_id: fo?._id ?? null,
      status: 'pending',
      fraud_signals: [],
      rewarded_at: null,
      created_at: iso(createdAt),
    });
  }
  // ineligible ×3 (voided with a note)
  for (const [ri, ii] of [
    [7, 27],
    [8, 28],
    [9, 29],
  ]) {
    const invitee = CUSTOMERS[ii],
      fo = firstOrderOf(invitee);
    referrals.push({
      referrer_id: CUSTOMERS[ri].id,
      invitee_id: invitee.id,
      code_used: codeOf(CUSTOMERS[ri]),
      invitee_first_order_id: fo?._id ?? null,
      status: 'ineligible',
      fraud_signals: [],
      rewarded_at: null,
      admin_note: pick([
        'Invitee order below the minimum',
        'Same household as referrer',
        'Invitee account closed',
      ]),
      created_at: iso(NOW - between(8, 30) * DAY),
    });
  }
  // fraud chain ×7: customer 5 → 30..36 inside 24 h, five days ago
  const chainStart = at(5, 9, 10);
  for (let k = 0; k < 7; k++) {
    const invitee = CUSTOMERS[30 + k];
    referrals.push({
      referrer_id: CUSTOMERS[5].id,
      invitee_id: invitee.id,
      code_used: codeOf(CUSTOMERS[5]),
      invitee_first_order_id: k === 0 ? (firstOrderOf(invitee)?._id ?? null) : null,
      status: k < 4 ? 'fraud_flagged' : 'pending',
      fraud_signals: k < 4 ? ['same_device'] : [],
      rewarded_at: null,
      admin_note: k < 4 ? 'Same device fingerprint across sign-ups' : null,
      created_at: iso(chainStart + k * between(60, 170) * MIN),
    });
  }
  // circular pair 10 ↔ 11
  referrals.push({
    referrer_id: CUSTOMERS[10].id,
    invitee_id: CUSTOMERS[11].id,
    code_used: codeOf(CUSTOMERS[10]),
    invitee_first_order_id: firstOrderOf(CUSTOMERS[11])?._id ?? null,
    status: 'pending',
    fraud_signals: [],
    rewarded_at: null,
    created_at: iso(NOW - 9 * DAY),
  });
  referrals.push({
    referrer_id: CUSTOMERS[11].id,
    invitee_id: CUSTOMERS[10].id,
    code_used: codeOf(CUSTOMERS[11]),
    invitee_first_order_id: firstOrderOf(CUSTOMERS[10])?._id ?? null,
    status: 'pending',
    fraud_signals: [],
    rewarded_at: null,
    created_at: iso(NOW - 9 * DAY + 3 * HOUR),
  });
  const referralRows = await insert(
    'referrals',
    referrals.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_')))),
    { returning: true, select: 'id,invitee_id' },
  );
  referralRows.forEach((row, i) => (referrals[i]._id = row.id));
  for (const r of referrals.filter((x) => x.status === 'credited')) {
    txs.push({
      wallet_id: r._referrer.id,
      type: 'referral_credit',
      direction: '+',
      amount_kobo: referralReward,
      _ts: r._rewardedAt,
      note: `Referral reward — ${r._invitee.name}`,
      related_referral_id: r._id,
    });
    txs.push({
      wallet_id: r._invitee.id,
      type: 'referral_credit',
      direction: '+',
      amount_kobo: Number(settings['referral.reward_invitee_kobo'] ?? 50000),
      _ts: r._rewardedAt + 2 * SEC,
      note: 'Welcome reward',
      related_referral_id: r._id,
    });
    credited.push(r);
  }
  console.log(
    `✓ ${referralCodes.length} referral codes, ${referrals.length} referrals (${credited.length} credited, fraud chain of 7, circular pair)`,
  );

  // ---- 6. wallet ledger: intents, auto top-ups, payouts, chronological insert ----

  // 3 failed Paystack attempts before wallet-paid orders (then paid from wallet)
  const failedTargets = shuffle(
    orders.filter((o) => o.status === 'delivered' && o._paidWith === 'wallet'),
  ).slice(0, 3);
  const FAILS = ['Insufficient funds', 'Declined by issuer', 'Transaction timed out'];
  failedTargets.forEach((o, i) => {
    const key = `fail-${i}`,
      t = new Date(o.placed_at).getTime() - 3 * MIN,
      ref = `T${between(100000000, 999999999)}F${i}`;
    intents.push({
      _key: key,
      provider: 'paystack',
      external_ref: ref,
      user_id: o._customer.id,
      order_id: o._id,
      amount_minor: o.total_kobo,
      currency: 'NGN',
      status: 'failed',
      purpose: 'order_payment',
      raw_metadata: { channel: 'card', failure_reason: FAILS[i] },
      created_at: iso(t),
      updated_at: iso(t + 40 * SEC),
    });
    paymentEvents.push({
      _intentKey: key,
      type: 'webhook_received',
      from_status: 'pending',
      to_status: 'failed',
      raw_payload: { event: 'charge.failed', gateway_response: FAILS[i], reference: ref },
      created_at: iso(t + 40 * SEC),
    });
  });

  // customers: top up before a spend when the balance is short (Paystack wallet_fund)
  const bal = {};
  const sortedTx = [...txs].sort((a, b) => a._ts - b._ts);
  const fundsToAdd = [];
  for (const t of sortedTx) {
    bal[t.wallet_id] ??= 0;
    if (t.direction === '-' && bal[t.wallet_id] < t.amount_kobo) {
      const need = t.amount_kobo - bal[t.wallet_id] + between(0, 30) * 10000;
      const amount = Math.ceil(need / 500000) * 500000;
      const key = `fund-${fundsToAdd.length}`,
        ref = `T${between(100000000, 999999999)}W${fundsToAdd.length}`;
      const tsF = t._ts - 90 * SEC;
      intents.push({
        _key: key,
        provider: 'paystack',
        external_ref: ref,
        user_id: t.wallet_id,
        amount_minor: amount,
        currency: 'NGN',
        status: tsF < NOW - 2 * DAY ? 'settled' : 'captured',
        purpose: 'wallet_fund',
        raw_metadata: { channel: pick(['card', 'bank_transfer', 'ussd']) },
        authorized_at: iso(tsF - 20 * SEC),
        captured_at: iso(tsF - 10 * SEC),
        settled_at: tsF < NOW - 2 * DAY ? iso(tsF + DAY) : null,
        created_at: iso(tsF - 30 * SEC),
        updated_at: iso(tsF - 10 * SEC),
      });
      paymentEvents.push({
        _intentKey: key,
        type: 'webhook_received',
        from_status: 'pending',
        to_status: 'captured',
        raw_payload: { event: 'charge.success', reference: ref, amount },
        created_at: iso(tsF - 10 * SEC),
      });
      fundsToAdd.push({
        wallet_id: t.wallet_id,
        type: 'fund',
        direction: '+',
        amount_kobo: amount,
        _ts: tsF,
        note: `Wallet top-up ${ref}`,
        _intentKey: key,
      });
      bal[t.wallet_id] += amount;
    }
    bal[t.wallet_id] += t.direction === '+' ? t.amount_kobo : -t.amount_kobo;
  }
  txs.push(...fundsToAdd);

  // A standing float, so somebody can actually pay from a wallet TODAY.
  // ---------------------------------------------------------------------
  // The top-ups above are all historical: each one funds a spend that has
  // already happened, so every demo customer ends the seed at roughly zero and
  // "Pay with Errand wallet" is unusable for all forty of them. That was fine
  // while checkout was a mock; it is not fine now that `order__take_payment`
  // debits a real balance (20260912000004), because it means no agent, QA run
  // or demo can exercise the settled path without hand-crafting a credit first.
  //
  // Three customers, funded an hour ago through a real Paystack wallet_fund
  // intent so the money has the same provenance as every other credit here and
  // shows up on the wallet page exactly as a customer's own top-up would.
  const WALLET_FLOAT_KOBO = 2500000; // ₦25,000 — two or three orders' worth
  CUSTOMERS.slice(0, 3).forEach((c, i) => {
    const key = `float-${i}`;
    const ref = `T${between(100000000, 999999999)}F${i}L`;
    const t = NOW - (1 + i) * HOUR;
    intents.push({
      _key: key,
      provider: 'paystack',
      external_ref: ref,
      user_id: c.id,
      amount_minor: WALLET_FLOAT_KOBO,
      currency: 'NGN',
      status: 'captured',
      purpose: 'wallet_fund',
      raw_metadata: { channel: 'card', kind: 'wallet_topup' },
      authorized_at: iso(t - 20 * SEC),
      captured_at: iso(t - 10 * SEC),
      created_at: iso(t - 30 * SEC),
      updated_at: iso(t - 10 * SEC),
    });
    paymentEvents.push({
      _intentKey: key,
      type: 'webhook_received',
      from_status: 'pending',
      to_status: 'captured',
      raw_payload: { event: 'charge.success', reference: ref, amount: WALLET_FLOAT_KOBO },
      created_at: iso(t - 10 * SEC),
    });
    txs.push({
      wallet_id: c.id,
      type: 'fund',
      direction: '+',
      amount_kobo: WALLET_FLOAT_KOBO,
      _ts: t,
      note: `Wallet top-up ${ref}`,
      _intentKey: key,
    });
  });
  console.log(
    `· ₦${(WALLET_FLOAT_KOBO / 100).toLocaleString('en-NG')} standing float for ${CUSTOMERS.slice(
      0,
      3,
    )
      .map((c) => c.name)
      .join(', ')} — so the wallet payment path is usable out of the box`,
  );

  // payouts: weekly for runners + vendor owners (paid), plus last week's pending / processing / failed
  const payees = [
    ...RUNNERS.map((r) => ({ id: r.id, name: r.name })),
    ...VENDORS.map((v) => ({
      id: v.ownerId,
      name: v.owner,
      bank: v.bankAccount ?? null,
      vendor: v,
    })),
  ];
  const payoutRows = [];
  // balance at time t = ledger rows so far minus payouts already requested (their debits are pushed after insert)
  const balanceAt = (wallet, t) =>
    txs
      .filter((x) => x.wallet_id === wallet && x._ts <= t)
      .reduce((s, x) => s + (x.direction === '+' ? x.amount_kobo : -x.amount_kobo), 0) -
    payoutRows
      .filter((p) => p._wallet === wallet && p._requestedAt <= t && p.status !== 'failed')
      .reduce((s, p) => s + p._amount, 0);
  const lagosDow = new Date(NOW + LAGOS).getUTCDay(); // 0 = Sunday
  const lastSunday = todayStart - ((lagosDow + 7) % 7) * DAY; // most recent Sunday 00:00 (today if Sunday)
  for (let w = 5; w >= 1; w--) {
    const weekEnd = lastSunday - (w - 1) * 7 * DAY; // Sunday 00:00 closing week w
    const requestedAt = weekEnd - 6 * HOUR; // Saturday 18:00
    const periodStart = weekEnd - 7 * DAY;
    let slots =
      w === 1
        ? ['pending', 'pending', 'pending', 'processing', 'failed']
        : ['paid', 'paid', 'paid', 'paid'];
    for (const p of shuffle(payees)) {
      if (!slots.length) break;
      // Riders get no OPEN payout from this loop: their pending / processing /
      // cancelled ones are created below through the real runner RPCs, and
      // runner_request_payout refuses a second one while any is still open.
      if (w === 1 && !p.vendor) continue;
      const b = balanceAt(p.id, requestedAt);
      if (b < 300000) continue;
      const amount = Math.floor((b * 0.9) / 10000) * 10000;
      const status = slots.shift();
      if (p.vendor && !p.bank) continue; // vendors pay out only to a verified account
      const acct = p.bank?.account_number ?? String(between(1000000000, 2147483647));
      const row = {
        user_id: p.id,
        amount_kobo: amount,
        currency: 'NGN',
        provider: 'paystack',
        destination_bank: p.bank?.bank_name ?? pick(BANKS),
        destination_account_number: acct,
        destination_account_name: p.bank?.account_name ?? p.name,
        bank_account_id: p.bank?.id ?? null,
        _vendor: p.vendor ?? null,
        external_ref:
          status === 'paid' || status === 'processing'
            ? `TRF_${between(100000, 999999)}${w}`
            : null,
        status,
        failure_reason: status === 'failed' ? 'Account number could not be resolved' : null,
        requested_at: iso(requestedAt),
        processed_at: status === 'pending' ? null : iso(requestedAt + 2 * HOUR),
        paid_at: status === 'paid' ? iso(requestedAt + 3 * HOUR) : null,
        period_start: dateOnly(periodStart),
        period_end: dateOnly(weekEnd - 1),
        updated_at: iso(status === 'pending' ? requestedAt : requestedAt + 3 * HOUR),
        _amount: amount,
        _wallet: p.id,
        _requestedAt: requestedAt,
      };
      payoutRows.push(row);
    }
  }
  const insertedPayouts = await insert(
    'payouts',
    payoutRows.map((r) =>
      Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_'))),
    ),
    { returning: true, select: 'id,status' },
  );
  insertedPayouts.forEach((row, i) => {
    const p = payoutRows[i];
    txs.push({
      wallet_id: p._wallet,
      type: 'payout',
      direction: '-',
      amount_kobo: p._amount,
      _ts: p._requestedAt,
      note: `Payout to ${p.destination_bank} ••••${p.destination_account_number.slice(-4)}`,
      related_payout_id: row.id,
    });
    if (p.status === 'failed')
      txs.push({
        wallet_id: p._wallet,
        type: 'payout',
        direction: '+',
        amount_kobo: p._amount,
        _ts: p._requestedAt + 2 * HOUR + MIN,
        note: 'payout reversed',
        related_payout_id: row.id,
      });
  });
  console.log(
    `✓ ${insertedPayouts.length} payouts (${payoutRows.filter((p) => p.status === 'paid').length} paid, 3 pending, 1 processing, 1 failed)`,
  );

  // intents + events
  const intentRows = await insert(
    'payment_intents',
    intents.map((it) => ({ ...it, order_id: it.order_id ?? orderIdFor(it._orderIndex) })),
    { returning: true, select: 'id' },
  );
  const intentId = {};
  intentRows.forEach((row, i) => (intentId[intents[i]._key] = row.id));
  await insert(
    'payment_events',
    paymentEvents.map((e) => ({
      intent_id: intentId[e._intentKey],
      type: e.type,
      from_status: e.from_status,
      to_status: e.to_status,
      provider_signature_hash: 'sha512:' + between(100000, 999999),
      raw_payload: e.raw_payload,
      created_at: e.created_at,
    })),
  );
  console.log(`✓ ${intentRows.length} payment intents, ${paymentEvents.length} payment events`);

  // chronological ledger insert; per-wallet timestamps strictly increasing so running balances match balance_after
  txs.sort((a, b) => a._ts - b._ts);
  const lastTs = {};
  let txn = 0;
  const txRows = txs.map((t) => {
    let ts = t._ts;
    if (lastTs[t.wallet_id] !== undefined && ts <= lastTs[t.wallet_id])
      ts = lastTs[t.wallet_id] + SEC;
    lastTs[t.wallet_id] = ts;
    return {
      wallet_id: t.wallet_id,
      type: t.type,
      direction: t.direction,
      status: 'completed',
      amount_kobo: t.amount_kobo,
      balance_after: 0,
      related_order_id: orderIdFor(t._orderIndex),
      related_payout_id: t.related_payout_id ?? null,
      related_intent_id: t._intentKey ? intentId[t._intentKey] : null,
      related_referral_id: t.related_referral_id ?? null,
      actor_id: t._actor ?? null,
      note: t.note ?? null,
      idempotency_key: `demo-${txn++}-${Math.floor(rnd() * 1e9)}`,
      created_at: iso(ts),
    };
  });
  await insert('wallet_transactions', txRows, { chunk: 150 });
  console.log(`✓ ${txRows.length} wallet transactions (ledger reconciles)`);

  // Errand's own income. The seeded orders are written straight to the table
  // rather than through runner_confirm_delivery, so nothing records the vendor
  // commission or the service fee they earned. platform__backfill_ledger reads
  // each settled order and writes exactly what settlement would have written,
  // with the same idempotency keys and the delivery's own timestamp, so the
  // admin revenue page has a history instead of a single day. Idempotent.
  const ledger = await rest('rpc/platform__backfill_ledger', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  console.log(
    `✓ platform ledger backfilled: ${ledger.rows_written} rows over ${ledger.orders_scanned} settled orders`,
  );

  // trips_count from delivered orders
  for (const r of RUNNERS)
    await patch('runners', `user_id=eq.${r.id}`, {
      trips_count: orders.filter((o) => o._runner?.id === r.id && o.status === 'delivered').length,
    });

  // DELIBERATE DRIFT — the only place balances are written directly. Small and documented:
  //   customer 7: +₦250 (balance higher than the ledger), vendor owner 1: −₦120 (lower),
  //   runner 6: +₦180, so /wallet-recon catches one of each kind of account.
  async function nudgeDrift() {
    const [w1] = await get(`wallets?user_id=eq.${CUSTOMERS[7].id}&select=balance_kobo`);
    await patch('wallets', `user_id=eq.${CUSTOMERS[7].id}`, {
      balance_kobo: w1.balance_kobo + 25000,
    });
    const [w2] = await get(`wallets?user_id=eq.${VENDORS[1].ownerId}&select=balance_kobo`);
    await patch('wallets', `user_id=eq.${VENDORS[1].ownerId}`, {
      balance_kobo: Math.max(0, w2.balance_kobo - 12000),
    });
    const [w3] = await get(`wallets?user_id=eq.${RUNNERS[6].id}&select=balance_kobo`);
    await patch('wallets', `user_id=eq.${RUNNERS[6].id}`, {
      balance_kobo: w3.balance_kobo + 18000,
    });
  }
  await nudgeDrift();
  console.log(
    '✓ deliberate drift: +₦250 on a customer wallet, −₦120 on a vendor wallet, +₦180 on a runner wallet',
  );

  // ---- 7. notifications ------------------------------------------------------------
  const CHANNELS = [
    'push',
    'push',
    'push',
    'push',
    'sms',
    'sms',
    'sms',
    'whatsapp',
    'whatsapp',
    'email',
    'in_app',
  ];
  const PROVIDER = {
    push: 'web_push',
    sms: 'termii',
    whatsapp: 'twilio',
    email: 'resend',
    in_app: null,
  };
  const ERRORS = {
    push: 'web-push: 410 Gone (subscription expired)',
    sms: 'Termii: 400 Invalid phone number',
    whatsapp: 'Twilio: 63016 Failed to send freeform message (outside 24h window)',
    email: 'Resend: 422 recipient rejected',
    in_app: null,
  };
  const dest = (ch, user) =>
    ch === 'email'
      ? `${user.name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`
      : ch === 'push'
        ? `https://fcm.googleapis.com/fcm/send/${between(100000, 999999)}`
        : user.phone;
  const notifications = [];
  const notify = (user, ch, template, payload, t, orderId = null) => {
    const r = rnd();
    const status =
      r < 0.5
        ? 'sent'
        : r < 0.75
          ? 'delivered'
          : r < 0.85
            ? 'failed'
            : r < 0.93
              ? 'pending'
              : 'bounced';
    notifications.push({
      user_id: user.id,
      channel: ch,
      template_key: template,
      payload,
      destination: dest(ch, user),
      provider: PROVIDER[ch],
      provider_ref:
        status === 'pending' || !PROVIDER[ch]
          ? null
          : `${PROVIDER[ch]}-${between(100000000, 999999999)}`,
      status,
      error: status === 'failed' ? ERRORS[ch] : null,
      related_order_id: orderId,
      created_at: iso(t),
      sent_at: status === 'sent' || status === 'delivered' ? iso(t + between(1, 8) * SEC) : null,
    });
  };
  const sampleOrders = shuffle(orders).slice(0, 22);
  for (const o of sampleOrders) {
    const t0 = new Date(o.placed_at).getTime();
    notify(
      o._customer,
      pick(CHANNELS),
      'order_created',
      { ref: o._ref, total_kobo: o.total_kobo },
      t0 + 2 * SEC,
      o._id,
    );
    if (o.accepted_at)
      notify(
        o._customer,
        pick(CHANNELS),
        'order_accepted',
        { ref: o._ref },
        new Date(o.accepted_at).getTime() + 2 * SEC,
        o._id,
      );
    if (o._runner && o._events.some((e) => e.type === 'runner_accepted'))
      notify(
        o._customer,
        pick(CHANNELS),
        'runner_assigned',
        { ref: o._ref, runner: o._runner.name },
        new Date(o._events.find((e) => e.type === 'runner_accepted').created_at).getTime() +
          2 * SEC,
        o._id,
      );
    if (o.picked_up_at)
      notify(
        o._customer,
        pick(CHANNELS),
        'runner_picked_up',
        { ref: o._ref },
        new Date(o.picked_up_at).getTime() + 2 * SEC,
        o._id,
      );
    if (o.status === 'delivered' && chance(0.6))
      notify(
        o._customer,
        'push',
        'eta_15_min',
        { ref: o._ref, eta: 15 },
        new Date(o.delivered_at).getTime() - 15 * MIN,
        o._id,
      );
    if (o.delivered_at)
      notify(
        o._customer,
        pick(CHANNELS),
        'delivered',
        { ref: o._ref },
        new Date(o.delivered_at).getTime() + 3 * SEC,
        o._id,
      );
    if (o.status.startsWith('cancelled'))
      notify(
        o._customer,
        pick(CHANNELS),
        'cancelled',
        { ref: o._ref, reason: o.cancel_reason },
        new Date(o.cancelled_at).getTime() + 2 * SEC,
        o._id,
      );
    if (o.status === 'failed_no_runner')
      notify(
        o._customer,
        'sms',
        'no_runner_found',
        { ref: o._ref },
        new Date(o.cancelled_at).getTime() + 2 * SEC,
        o._id,
      );
    if (o._diaspora)
      notify(
        o._customer,
        'email',
        'diaspora_receipt',
        { ref: o._ref, currency: o._diaspora.currency },
        t0 + 30 * SEC,
        o._id,
      );
  }
  for (const o of failedTargets)
    notify(
      o._customer,
      'push',
      'payment_failed',
      { ref: o._ref },
      new Date(o.placed_at).getTime() - 2 * MIN,
      o._id,
    );
  for (let i = 0; i < 12; i++) {
    const c = pick(CUSTOMERS);
    notify(
      c,
      'sms',
      'otp_login',
      { code_length: 6 },
      NOW - between(1, 40) * DAY - between(0, 23) * HOUR,
    );
  }
  for (const p of [
    ...RUNNERS.slice(0, 6),
    ...VENDORS.slice(0, 5).map((v) => ({ id: v.ownerId, name: v.owner, phone: v.ownerPhone })),
  ])
    notify(
      p,
      pick(['email', 'whatsapp', 'push']),
      'weekly_earnings',
      { week: dateOnly(lastSunday - 7 * DAY) },
      lastSunday - 7 * DAY + 9 * HOUR,
    );
  await insert('notification_log', notifications);
  console.log(`✓ ${notifications.length} notifications`);

  // ---- 8. admin actions through the real RPCs -------------------------------------------
  const credsPath = resolve(root, '.qa/credentials.json');
  let qa = null;
  if (existsSync(credsPath)) {
    const creds = JSON.parse(readFileSync(credsPath, 'utf8'));
    qa = await signIn(creds.email, creds.password);
  } else
    console.warn(
      '• .qa/credentials.json missing — skipping QA-admin RPC actions (disputes, refund, suspensions, notes)',
    );
  const ops = await signIn(DEMO_ADMIN.email, DEMO_ADMIN.password);

  // demo admin: announcements + two dual-approval proposals
  await rpc(ops, 'admin_upsert_announcement', {
    _payload: {
      title: 'Free delivery this Saturday at Eke market',
      body_md:
        'Order from any **Eke Umunnachi** vendor on Saturday and pay **no delivery fee**. Offer applies to orders above ₦3,000.',
      audience: ['customer'],
      starts_at: iso(NOW - DAY),
      ends_at: iso(NOW + 4 * DAY),
      is_active: true,
    },
  });
  await rpc(ops, 'admin_upsert_announcement', {
    _payload: {
      title: 'Runner safety briefing — Thursday 7am',
      body_md:
        'All runners: reflective vests will be handed out at the Nkwo park. Attendance counts toward the weekly bonus.',
      audience: ['runner'],
      starts_at: iso(NOW + 2 * DAY),
      ends_at: iso(NOW + 5 * DAY),
      is_active: true,
    },
  });
  await rpc(ops, 'admin_upsert_announcement', {
    _payload: {
      title: 'Commission holiday for new vendors ended',
      body_md:
        'The 0% commission window for vendors who joined in August has closed. Standard rates apply from this week.',
      audience: ['vendor_owner'],
      starts_at: iso(NOW - 10 * DAY),
      ends_at: iso(NOW - 3 * DAY),
      is_active: true,
    },
  });
  await rpc(ops, 'admin_update_setting', {
    _key: 'pricing.vendor_commission_pct',
    _value: 12.5,
    _note: 'Proposal: align with Q4 margin target',
  });
  await rpc(ops, 'admin_update_setting', {
    _key: 'dispatch.offer_ttl_seconds',
    _value: 20,
    _note: 'Runners on bicycles need a longer accept window',
  });
  console.log('✓ 3 announcements, 2 pending setting proposals (by the demo admin)');

  if (qa) {
    for (const o of toDispute)
      await rpc(qa, 'admin_mark_disputed', {
        _order_id: o._id,
        _reason: pick([
          'Customer says the order never arrived',
          'Wrong items delivered, customer sent photos',
        ]),
      });
    await rpc(qa, 'admin_issue_refund', {
      _order_id: toRefund._id,
      _amount_kobo: 50000,
      _reason: 'Missing drink — partial refund',
    });
    await rpc(qa, 'admin_cancel_order', {
      _order_id: toAdminCancel._id,
      _reason: 'Stuck in preparing for over an hour — customer refunded',
    });
    for (const o of [
      live[0],
      live[3],
      orders.find((x) => x.status === 'failed_no_runner') ?? live[4],
    ])
      await rpc(qa, 'admin_add_order_note', {
        _order_id: o._id,
        _note: pick([
          'Called the vendor, they are on it',
          'Customer phoned support — asked for an update',
          'Watching this one; no runners near Nkwelle',
        ]),
      });
    await rpc(qa, 'admin_set_vendor_status', {
      _vendor_id: VENDORS[VENDOR_TO_SUSPEND].id,
      _status: 'suspended',
      _reason: 'Expired PCN licence on file',
    });
    await rpc(qa, 'admin_set_runner_status', {
      _runner_id: RUNNERS[9].id,
      _status: 'suspended',
      _note: 'Three no-shows after accepting offers',
    });
    await rpc(qa, 'admin_flag_referral', {
      _id: referrals[referrals.length - 2]._id,
      _flag: 'circular_referral',
      _note: 'Referred each other within three hours',
    });
    await rpc(qa, 'admin_set_user_banned', {
      _user_id: CUSTOMERS[33].id,
      _banned: true,
      _reason: 'Chargeback fraud — confirmed by Paystack',
    });
    await rpc(qa, 'admin_wallet_recon_run', {});
    console.log(
      '✓ QA-admin RPC actions: 2 disputes, 1 partial refund, 1 admin cancel, 3 notes, vendor suspended, runner suspended, referral flagged, user banned, reconciliation run',
    );
  }

  // ---- 9. vendor app: KYC, billing, attendance, vendor audit log, notifications, QA credentials ----
  // Two audiences live in subscription_plans from 20260911000004. Vendor plans
  // only here; the runner plans are read in 10h, where the riders are.
  const plans = Object.fromEntries(
    (
      await get(
        'subscription_plans?select=id,code,price_kobo,interval,trial_days&audience=eq.vendor',
      )
    ).map((p) => [p.code, p]),
  );
  const requirements = await get(
    'kyc_requirements?select=key,type,required,options&order=sort_order',
  );
  const marketOption = (v) =>
    (requirements.find((r) => r.key === 'market')?.options ?? []).find((o) => o.label === v.market)
      ?.value ?? null;
  const UAS_V = [
    'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Linux; Android 12; TECNO KI5q) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 14; Infinix X6716) AppleWebKit/537.36 Chrome/127.0 Mobile Safari/537.36',
  ];
  const IPS_V = [
    '102.89.44.12',
    '105.112.63.201',
    '197.210.78.5',
    '41.58.201.77',
    '102.88.9.140',
    '129.205.113.8',
  ];
  const vendorAudit = [];
  const vAudit = (v, action, t, meta = {}, o = {}) =>
    vendorAudit.push({
      vendor_id: v.id,
      actor_id: o.actor === undefined ? v.ownerId : o.actor,
      action,
      entity_type: o.entity_type ?? 'vendor',
      entity_id: o.entity_id === undefined ? v.id : o.entity_id,
      meta,
      ip: o.actor === null ? null : pick(IPS_V),
      user_agent: o.actor === null ? null : pick(UAS_V),
      created_at: iso(t),
    });
  const vendorNotifs = [];
  const vNotify = (v, kind, title, body, t, extra = {}, read = null) =>
    vendorNotifs.push({
      user_id: v.ownerId,
      channel: 'in_app',
      template_key: kind,
      payload: { kind, title, body, ...extra },
      status: 'sent',
      related_order_id: extra.order_id ?? null,
      created_at: iso(t),
      sent_at: iso(t),
      read_at:
        (read ?? chance(0.6)) && t < NOW - 10 * MIN
          ? iso(Math.min(NOW - MIN, t + between(2, 600) * MIN))
          : null,
    });

  // 9a. KYC rows + answers (file answers point at a placeholder image uploaded below)
  const kycRows = [],
    kycAnswers = [];
  for (const v of VENDORS) {
    const t0 = v.createdAt + between(6, 40) * HOUR;
    if (v.kyc === 'not_started') {
      kycRows.push({ vendor_id: v.id, status: 'not_started', created_at: iso(t0) });
      continue;
    }
    const values = {
      business_name: v.name,
      owner_id_document: 'file',
      shop_photo: 'file',
      cac_number: chance(0.5) ? `RC${between(100000, 999999)}` : null,
      address: `${between(2, 40)} ${pick(STREETS)}, ${v.village}`,
      market: marketOption(v),
      bank_details_ack: true,
      terms_accepted: true,
    };
    for (const r of requirements) {
      const val = values[r.key];
      if (val === null || val === undefined) continue;
      const tA = t0 + between(0, 90) * MIN;
      if (r.type === 'file') {
        const file = r.key === 'shop_photo' ? 'front.jpg' : 'nin.jpg';
        // The draw that used to be the size stays, so every choice after it is
        // the same as before; the size recorded is the placeholder's own.
        void between(120000, 900000);
        kycAnswers.push({
          vendor_id: v.id,
          requirement_key: r.key,
          value: { name: file, size: KYC_PLACEHOLDER.length, mime: KYC_PLACEHOLDER_MIME },
          file_path: `${v.id}/${r.key}/${file}`,
          updated_at: iso(tA),
        });
      } else
        kycAnswers.push({
          vendor_id: v.id,
          requirement_key: r.key,
          value: val,
          file_path: null,
          updated_at: iso(tA),
        });
      vAudit(
        v,
        'kyc.answer_saved',
        tA,
        { key: r.key, has_file: r.type === 'file' },
        { entity_type: 'kyc_requirement', entity_id: null },
      );
    }
    const submittedAt = v.kyc === 'submitted' ? NOW - between(3, 30) * HOUR : t0 + 2 * HOUR;
    vAudit(v, 'kyc.submitted', submittedAt, { answered: 7, required: 7 });
    if (v.kyc === 'approved') {
      const reviewedAt = submittedAt + between(2, 30) * HOUR;
      kycRows.push({
        vendor_id: v.id,
        status: 'approved',
        submitted_at: iso(submittedAt),
        reviewed_by: demoAdminId,
        reviewed_at: iso(reviewedAt),
        review_note: null,
        created_at: iso(t0),
      });
      vAudit(
        v,
        'kyc.approved',
        reviewedAt,
        { previous_status: 'submitted', note: null },
        { actor: demoAdminId },
      );
      vNotify(
        v,
        'kyc_approved',
        'Your stall is verified',
        `Everything on Errand is now unlocked for ${v.name}.`,
        reviewedAt,
        {},
        true,
      );
    } else {
      kycRows.push({
        vendor_id: v.id,
        status: 'submitted',
        submitted_at: iso(submittedAt),
        created_at: iso(t0),
      }); // approved_by_rpc / changes_requested are reviewed below through admin_review_kyc
    }
  }
  await insert('vendor_kyc', kycRows);
  await insert('vendor_kyc_answers', kycAnswers);
  const vendorKycPaths = kycAnswers.filter((a) => a.file_path).map((a) => a.file_path);
  await uploadKycPlaceholders('vendor-kyc', vendorKycPaths);
  const reviewer = qa ?? ops;
  await rpc(reviewer, 'admin_review_kyc', { _vendor_id: VENDORS[9].id, _decision: 'approved' });
  await rpc(reviewer, 'admin_review_kyc', {
    _vendor_id: VENDORS[4].id,
    _decision: 'changes_requested',
    _note: 'The shop photo is blurry — please retake it in daylight, showing the signboard.',
  });
  console.log(
    `✓ KYC: ${kycRows.length} vendor_kyc rows, ${kycAnswers.length} answers; 1 approved + 1 changes_requested through admin_review_kyc`,
  );

  // 9b. billing: subscriptions, payments, overrides, feature overrides
  const subRows = [],
    subPayments = [],
    overrides = [],
    featureOverrides = [];
  const MONTH = 30 * DAY;
  VENDORS.forEach((v, i) => {
    const b = VENDOR_BILLING[i];
    if (!b) return;
    if (b.override) {
      overrides.push({
        vendor_id: v.id,
        mode: b.override.mode,
        custom_fee_pct: b.override.custom_fee_pct ?? null,
        plan_id: null,
        note: b.override.note,
        set_by: demoAdminId,
        set_at: iso(v.createdAt + 3 * DAY),
      });
      vAudit(
        v,
        'billing.override_set',
        v.createdAt + 3 * DAY,
        {
          mode: b.override.mode,
          custom_fee_pct: b.override.custom_fee_pct ?? null,
          note: b.override.note,
        },
        { actor: demoAdminId },
      );
    }
    if (b.feature) {
      const [feature, enabled, note] = b.feature;
      featureOverrides.push({
        vendor_id: v.id,
        feature,
        enabled,
        note,
        set_by: demoAdminId,
        set_at: iso(NOW - between(2, 12) * DAY),
      });
      vAudit(
        v,
        'feature.override_set',
        NOW - between(2, 12) * DAY,
        { feature, enabled, note },
        { actor: demoAdminId },
      );
    }
    if (!b.plan) return;
    const plan = plans[b.plan];
    let periodStart,
      periodEnd,
      paidCount = b.paid ?? 0;
    if (b.status === 'trialing') {
      periodStart = todayStart - 5 * DAY + 9 * HOUR;
      periodEnd = periodStart + plan.trial_days * DAY;
    } else if (b.status === 'past_due' || b.status === 'expired') {
      periodEnd = todayStart - b.endedDaysAgo * DAY + between(6, 20) * HOUR;
      periodStart = periodEnd - MONTH;
    } else if (b.status === 'cancelled') {
      periodStart = todayStart - 20 * DAY + 10 * HOUR;
      periodEnd = periodStart + MONTH;
    } else {
      periodStart = todayStart - between(2, 26) * DAY + between(7, 21) * HOUR;
      periodEnd = periodStart + MONTH;
    }
    const firstStart = periodStart - Math.max(paidCount - 1, 0) * MONTH;
    v.billing = { plan: b.plan, status: b.status, periodEnd };
    subRows.push({
      vendor_id: v.id,
      plan_id: plan.id,
      status: b.status,
      current_period_start: iso(periodStart),
      current_period_end: iso(periodEnd),
      cancel_at_period_end: !!b.cancelAtPeriodEnd,
      source: b.source ?? 'self',
      note: b.note ?? null,
      created_at: iso(Math.min(firstStart, periodStart)),
      updated_at: iso(b.status === 'cancelled' ? NOW - 10 * DAY : periodStart),
      _vendor: v,
    });
    for (let k = paidCount - 1; k >= 0; k--) {
      const ps = periodStart - k * MONTH,
        pe = periodEnd - k * MONTH;
      const ref = `sub_${v.id.slice(0, 8)}_${plan.code}_${ps}`;
      subPayments.push({
        vendor_id: v.id,
        plan_id: plan.id,
        amount_kobo: plan.price_kobo,
        currency: 'NGN',
        provider: 'paystack',
        provider_ref: ref,
        status: 'paid',
        period_start: iso(ps),
        period_end: iso(pe),
        paid_at: iso(ps),
        raw: {
          provider: 'paystack',
          channel: pick(['card', 'bank_transfer', 'ussd']),
          via: k === 0 ? 'billing-verify' : 'paystack-webhook',
        },
        created_at: iso(ps),
        _vendor: v,
      });
      vAudit(
        v,
        'subscription.checkout_started',
        ps - 4 * MIN,
        { plan_code: plan.code, amount_kobo: plan.price_kobo, reference: ref },
        { entity_type: 'subscription_plan', entity_id: plan.id },
      );
      vAudit(
        v,
        'subscription.paid',
        ps,
        {
          reference: ref,
          plan_code: plan.code,
          amount_kobo: plan.price_kobo,
          period_start: iso(ps),
          period_end: iso(pe),
        },
        { actor: null, entity_type: 'subscription', entity_id: null },
      );
      vNotify(
        v,
        'subscription_paid',
        `${plan.code === 'pro' ? 'Pro' : 'Starter'} plan active`,
        `Payment received. Your plan runs until ${new Date(pe).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' })}.`,
        ps + 2 * SEC,
        {},
        k > 0 ? true : null,
      );
    }
    if (b.status === 'trialing') {
      vAudit(
        v,
        'subscription.set_by_admin',
        periodStart,
        { plan_code: plan.code, status: 'trialing', period_end: iso(periodEnd), note: b.note },
        { actor: demoAdminId, entity_type: 'subscription', entity_id: null },
      );
      vNotify(
        v,
        'subscription_assigned',
        'Your plan is now Pro',
        `Errand support put you on the Pro plan until ${new Date(periodEnd).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'Africa/Lagos' })}. Enjoy the trial.`,
        periodStart + MIN,
        {},
        true,
      );
      vNotify(
        v,
        'subscription_trial_ending',
        'Your Pro trial ends in 9 days',
        'Add a card in Billing to keep analytics, branding and priority dispatch.',
        NOW - 2 * HOUR,
        {},
        false,
      );
    }
    if (b.status === 'past_due') {
      vAudit(
        v,
        'subscription.past_due',
        periodEnd + HOUR,
        { grace_days: 3 },
        { actor: null, entity_type: 'subscription', entity_id: null },
      );
      vNotify(
        v,
        'subscription_past_due',
        'Payment due',
        'Your plan period ended. Renew within 3 days to keep your features.',
        periodEnd + HOUR,
        {},
        b.endedDaysAgo > 3 ? true : false,
      );
    }
    if (b.status === 'expired') {
      vAudit(
        v,
        'subscription.expired',
        periodEnd + 3 * DAY + HOUR,
        { grace_days: 3 },
        { actor: null, entity_type: 'subscription', entity_id: null },
      );
      vNotify(
        v,
        'subscription_expired',
        'Subscription expired',
        'Your plan expired. Renew in Billing to unlock your features.',
        periodEnd + 3 * DAY + HOUR,
        {},
        true,
      );
    }
    if (b.status === 'cancelled') {
      vAudit(
        v,
        'subscription.cancelled',
        NOW - 10 * DAY,
        { plan_id: plan.id, immediate: true },
        { entity_type: 'subscription', entity_id: null },
      );
      vNotify(
        v,
        'subscription_cancelled',
        'Subscription cancelled',
        'Gated features are locked from now. Choose a plan in Billing to unlock them again.',
        NOW - 10 * DAY,
        {},
        true,
      );
    }
    if (b.cancelAtPeriodEnd) {
      vAudit(
        v,
        'subscription.cancel_scheduled',
        NOW - 3 * DAY,
        { plan_id: plan.id, ends_at: iso(periodEnd) },
        { entity_type: 'subscription', entity_id: null },
      );
      vNotify(
        v,
        'subscription_cancel_scheduled',
        'Subscription ends soon',
        'Your plan stays active until the period ends. Renew any time to keep your features.',
        NOW - 3 * DAY,
        {},
        true,
      );
    }
  });
  const insertedSubs = await insert(
    'vendor_subscriptions',
    subRows.map(({ _vendor, ...r }) => r),
    { returning: true, select: 'id,vendor_id' },
  );
  const subIdByVendor = Object.fromEntries(insertedSubs.map((s) => [s.vendor_id, s.id]));
  await insert(
    'subscription_payments',
    subPayments.map(({ _vendor, ...r }) => ({
      ...r,
      subscription_id: subIdByVendor[r.vendor_id] ?? null,
    })),
  );
  await insert('vendor_billing_overrides', overrides);
  await insert('vendor_feature_overrides', featureOverrides);
  console.log(
    `✓ billing: ${insertedSubs.length} subscriptions, ${subPayments.length} payments, ${overrides.length} billing overrides, ${featureOverrides.length} feature overrides`,
  );

  // 9c. attendance for the last 14 days (+ the matching stall.opened / stall.closed audit rows and logins)
  const attendance = [];
  for (const v of VENDORS) {
    if (v.status === 'pending_review') continue;
    const suspendedAt = v === VENDORS[VENDOR_TO_SUSPEND] ? NOW - 3 * DAY : null;
    for (let d = 13; d >= 0; d--) {
      if (suspendedAt && at(d, v.opensHour) > suspendedAt) continue;
      const isToday = d === 0;
      if (!isToday && chance(0.12)) continue; // a day off
      // today's open never lands in the future (an early-morning seed opens the stall "a few minutes ago")
      const openT = isToday
        ? Math.min(at(d, v.opensHour, between(0, 40)), NOW - between(5, 30) * MIN)
        : at(d, v.opensHour, between(0, 40));
      if (openT > NOW) continue;
      vAudit(v, 'auth.login', openT - between(2, 6) * MIN, { method: 'otp' });
      attendance.push({
        vendor_id: v.id,
        actor_id: v.ownerId,
        action: 'open',
        note: null,
        source: 'vendor',
        created_at: iso(openT),
        _v: v,
      });
      vAudit(v, 'stall.opened', openT, { source: 'vendor', note: null });
      let closeT = null,
        note = null;
      if (!isToday) {
        closeT = at(d, v.closesHour, between(0, 40));
        note = chance(0.2)
          ? pick(['Sold out', 'Going to the market', 'Rain', 'Closing early today'])
          : null;
      } else if (v.status === 'closed') {
        closeT = NOW - between(30, 120) * MIN;
        note = v.category === 'other' ? 'Out of gas — back tomorrow' : 'Closed for today';
      }
      if (closeT && closeT > openT && closeT <= NOW) {
        attendance.push({
          vendor_id: v.id,
          actor_id: v.ownerId,
          action: 'close',
          note,
          source: 'vendor',
          created_at: iso(closeT),
          _v: v,
        });
        vAudit(v, 'stall.closed', closeT, { source: 'vendor', note });
        if (chance(0.7)) vAudit(v, 'auth.logout', closeT + between(1, 30) * MIN, {});
      }
    }
    if (suspendedAt) {
      attendance.push({
        vendor_id: v.id,
        actor_id: demoAdminId,
        action: 'close',
        note: 'Suspended: expired PCN licence on file',
        source: 'admin',
        created_at: iso(suspendedAt),
        _v: v,
      });
      vAudit(
        v,
        'stall.closed',
        suspendedAt,
        { source: 'admin', note: 'Suspended: expired PCN licence on file' },
        { actor: demoAdminId },
      );
      vNotify(
        v,
        'stall_closed_by_admin',
        'Your stall was closed by Errand support',
        'Reason: expired PCN licence on file. Upload the renewed licence in Onboarding to reopen.',
        suspendedAt,
        {},
        true,
      );
    }
  }
  await insert(
    'vendor_attendance_events',
    attendance.map(({ _v, ...r }) => r),
  );
  console.log(`✓ ${attendance.length} attendance events over 14 days`);

  // 9d. more vendor audit: menu edits, payouts, bank accounts, preferences; owner notifications for orders and payouts
  for (const v of VENDORS) {
    const items = (catalogue[v.id] ?? []).slice(0, 2);
    for (const it of items) {
      const t = NOW - between(1, 12) * DAY - between(0, 10) * HOUR;
      vAudit(
        v,
        it.source_type === 'menu_item' ? 'menu.item_updated' : 'inventory.item_updated',
        t,
        { name: it.name, changed: ['price_kobo'] },
        { entity_type: it.source_type, entity_id: it.id },
      );
    }
    if (v.slug === 'uche-suya-spot' && menuRows.find((m) => m.vendor_id === v.id)) {
      const m = menuRows.filter((m) => m.vendor_id === v.id)[4];
      if (m)
        vAudit(
          v,
          'menu.item_unavailable',
          NOW - 2 * DAY,
          { name: m.name, available: false },
          { entity_type: 'menu_item', entity_id: m.id },
        );
    }
    for (const it of invRows.filter((r) => r.vendor_id === v.id).slice(0, 1))
      vAudit(
        v,
        'inventory.stock_adjusted',
        NOW - between(1, 5) * DAY,
        { name: it.name, type: 'restock', delta: between(5, 20), reason: 'Market run' },
        { entity_type: 'inventory_item', entity_id: it.id },
      );
  }
  for (const b of bankRows.filter((x) => x.verified))
    vAudit(
      b._vendor,
      'bank_account.verified',
      new Date(b.created_at).getTime(),
      {
        bank_name: b.bank_name,
        account_last4: b.account_number.slice(-4),
        account_name: b.account_name,
        is_default: true,
      },
      { entity_type: 'bank_account', entity_id: b.id },
    );
  vAudit(VENDORS[DEMO_VENDOR], 'preferences.updated', NOW - 4 * DAY, {
    before: {},
    after: { accent: 'palm', theme: 'system', shop_display_name: "Obinna's Grill" },
    changed: ['accent', 'theme', 'shop_display_name'],
  });
  vAudit(VENDORS[DEMO_VENDOR], 'store.updated', NOW - 6 * DAY, {
    changed: ['tagline', 'closes_at'],
  });
  insertedPayouts.forEach((row, i) => {
    const p = payoutRows[i];
    if (!p._vendor) return;
    vAudit(
      p._vendor,
      'payout.requested',
      p._requestedAt,
      {
        amount_kobo: p._amount,
        bank_name: p.destination_bank,
        account_last4: p.destination_account_number.slice(-4),
      },
      { entity_type: 'payout', entity_id: row.id },
    );
    if (p.status === 'paid')
      vNotify(
        p._vendor,
        'payout_paid',
        'Payout sent',
        `₦${(p._amount / 100).toLocaleString('en-NG')} was sent to ${p.destination_bank} ••••${p.destination_account_number.slice(-4)}.`,
        new Date(p.paid_at).getTime(),
        {},
        true,
      );
    if (p.status === 'failed')
      vNotify(
        p._vendor,
        'payout_failed',
        'Payout failed',
        `${p.failure_reason}. The money is back in your wallet — check the account in Payouts.`,
        new Date(p.processed_at).getTime() + MIN,
        {},
        false,
      );
  });
  for (const o of orders) {
    if (!o._vendor) continue;
    const t0 = new Date(o.placed_at).getTime();
    if (t0 >= NOW - 6 * HOUR)
      vNotify(
        o._vendor,
        'order_placed',
        `New order ${o._ref}`,
        `${o._customer.name} ordered ${o._lines.length} item${o._lines.length > 1 ? 's' : ''} · ₦${(o.subtotal_kobo / 100).toLocaleString('en-NG')}`,
        t0 + 2 * SEC,
        { order_id: o._id, order_ref: o._ref },
        o.status === 'vendor_pending' ? false : null,
      );
    else if (chance(0.06))
      vNotify(
        o._vendor,
        'order_placed',
        `New order ${o._ref}`,
        `${o._customer.name} ordered ${o._lines.length} item${o._lines.length > 1 ? 's' : ''} · ₦${(o.subtotal_kobo / 100).toLocaleString('en-NG')}`,
        t0 + 2 * SEC,
        { order_id: o._id, order_ref: o._ref },
        true,
      );
    if (o.status === 'cancelled_by_customer' && chance(0.3))
      vNotify(
        o._vendor,
        'order_cancelled',
        `Order ${o._ref} cancelled`,
        `${o._customer.name} cancelled: ${o.cancel_reason}.`,
        new Date(o.cancelled_at).getTime() + 2 * SEC,
        { order_id: o._id, order_ref: o._ref },
        true,
      );
  }
  vendorAudit.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  await insert('vendor_audit_log', vendorAudit);
  await insert('notification_log', vendorNotifs);
  console.log(
    `✓ ${vendorAudit.length} vendor audit rows, ${vendorNotifs.length} vendor in-app notifications (${vendorNotifs.filter((n) => n.read_at).length} read)`,
  );

  // 9e. QA credentials for the vendor harness (git-ignored .qa/). Announced in the build log whenever this changes.
  const demo = VENDORS[DEMO_VENDOR];
  const billingLabel = (v) =>
    v.billing
      ? `${v.billing.plan} ${v.billing.status}`
      : (VENDOR_BILLING[VENDORS.indexOf(v)]?.override?.mode ?? 'platform_pct');
  mkdirSync(resolve(root, '.qa'), { recursive: true });
  writeFileSync(
    resolve(root, '.qa/vendor-credentials.json'),
    JSON.stringify(
      {
        vendor_id: demo.id,
        vendor_name: demo.name,
        owner_id: demo.ownerId,
        phone: demo.ownerPhone,
        email: demo.ownerEmail,
        password: demo.ownerPassword,
        note: 'QA identity of the demo vendor owner (Pro plan, KYC approved, stall open). Phone OTP is disabled on the project; sign in with email+password through GoTrue and inject the session cookies. Rewritten by every `pnpm db:seed:demo` run.',
        others: VENDORS.filter((v) => v !== demo).map((v) => ({
          vendor_id: v.id,
          vendor_name: v.name,
          phone: v.ownerPhone,
          email: v.ownerEmail,
          password: v.ownerPassword,
          state: `${v.status} · kyc ${v.kyc.replace('_by_rpc', '')} · ${billingLabel(v)}`,
        })),
      },
      null,
      2,
    ) + '\n',
  );
  console.log(
    `✓ wrote .qa/vendor-credentials.json (demo vendor ${demo.name}, ${demo.ownerPhone}, ${demo.ownerEmail}; ${VENDORS.length - 1} others)`,
  );

  // ~10 audit rows with ip/user_agent so those columns render
  const UAS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Safari/17.5',
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/128.0 Mobile Safari/537.36',
  ];
  const IPS = ['102.89.33.17', '197.210.52.4', '105.112.98.201', '41.58.144.9'];
  const actors = [ops.id, ...(qa ? [qa.id] : [])];
  await insert('audit_log', [
    ...VENDORS.slice(0, 3).map((v, i) => ({
      actor_id: pick(actors),
      action: 'vendor_status_changed',
      entity_type: 'vendor',
      entity_id: v.id,
      before: { status: 'pending_review' },
      after: { status: 'open', reason: 'Documents verified' },
      ip_address: pick(IPS),
      user_agent: pick(UAS),
      created_at: iso(NOW - (20 + i) * DAY),
    })),
    ...RUNNERS.slice(0, 3).map((r, i) => ({
      actor_id: pick(actors),
      action: 'role_granted',
      entity_type: 'user',
      entity_id: r.id,
      before: { roles: ['customer'] },
      after: { roles: ['customer', 'runner'], role: 'runner' },
      ip_address: pick(IPS),
      user_agent: pick(UAS),
      created_at: iso(NOW - (25 + i) * DAY),
    })),
    {
      actor_id: ops.id,
      action: 'setting_updated',
      entity_type: 'admin_settings',
      entity_id: null,
      before: { key: 'pricing.per_km_kobo', value: 12000 },
      after: { key: 'pricing.per_km_kobo', value: 15000 },
      ip_address: pick(IPS),
      user_agent: pick(UAS),
      created_at: iso(NOW - 12 * DAY),
    },
    {
      actor_id: ops.id,
      action: 'feature_flag_set',
      entity_type: 'feature_flag',
      entity_id: null,
      before: { key: 'features.pharmacy_category' },
      after: { key: 'features.pharmacy_category', enabled: true },
      ip_address: pick(IPS),
      user_agent: pick(UAS),
      created_at: iso(NOW - 11 * DAY),
    },
    {
      actor_id: pick(actors),
      action: 'payout.marked_paid',
      entity_type: 'payout',
      entity_id: insertedPayouts[0]?.id ?? null,
      before: { status: 'processing' },
      after: { status: 'paid' },
      ip_address: pick(IPS),
      user_agent: pick(UAS),
      created_at: iso(NOW - 8 * DAY),
    },
    {
      actor_id: pick(actors),
      action: 'menu_item_availability_set',
      entity_type: 'menu_item',
      entity_id: menuRows[3]?.id ?? null,
      before: { is_available: true },
      after: { is_available: false },
      ip_address: pick(IPS),
      user_agent: pick(UAS),
      created_at: iso(NOW - 2 * DAY),
    },
  ]);

  // ---- 10. runner app: KYC, bank verification, payouts, audit, notifications, QA credentials ----
  const runnerReqs = await get(
    'kyc_requirements?subject=eq.runner&select=key,type,required&order=sort_order',
  );
  const UAS_R = [
    'Mozilla/5.0 (Linux; Android 12; TECNO KI5q) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 13; Infinix X6716) AppleWebKit/537.36 Chrome/127.0 Mobile Safari/537.36',
    'Mozilla/5.0 (Linux; Android 11; itel A662L) AppleWebKit/537.36 Chrome/119.0 Mobile Safari/537.36',
  ];
  const runnerAudit = [];
  const rAudit = (r, action, t, meta = {}, o = {}) =>
    runnerAudit.push({
      runner_id: r.id,
      actor_id: o.actor === undefined ? r.id : o.actor,
      action,
      entity_type: o.entity_type ?? 'runner',
      entity_id: o.entity_id === undefined ? r.id : o.entity_id,
      meta,
      ip: o.actor === null ? null : pick(IPS_V),
      user_agent: o.actor === null ? null : pick(UAS_R),
      created_at: iso(t),
    });
  const runnerNotifs = [];
  const rNotify = (r, kind, title, body, t, extra = {}, read = null) =>
    runnerNotifs.push({
      user_id: r.id,
      channel: 'in_app',
      template_key: kind,
      payload: { kind, title, body, ...extra },
      status: 'sent',
      related_order_id: extra.order_id ?? null,
      created_at: iso(t),
      sent_at: iso(t),
      read_at:
        (read ?? chance(0.55)) && t < NOW - 10 * MIN
          ? iso(Math.min(NOW - MIN, t + between(2, 400) * MIN))
          : null,
    });

  // 10a. Know-Your-Runner rows + answers. File answers carry { name, size, mime }
  // and a <runner_id>/… path inside runner-kyc; like the vendor KYC files these
  // are DB rows only, no bytes in the bucket.
  const rKycRows = [],
    rKycAnswers = [];
  for (const r of RUNNERS) {
    const t0 = r.joined + between(4, 30) * HOUR;
    if (r.kyc === 'not_started') {
      rKycRows.push({ runner_id: r.id, status: 'not_started', created_at: iso(t0) });
      continue;
    }
    const values = {
      runner_id_document: 'file',
      runner_licence: 'file',
      runner_vehicle_photo: 'file',
      runner_plate_number: r.plate ?? null,
      runner_guarantor_name: `${pick(FIRST)} ${pick(LAST)}`,
      runner_guarantor_phone: phone(),
      runner_home_address: `${between(2, 40)} ${pick(STREETS)}, ${r.village}`,
      runner_bank_ack: true,
      runner_terms: true,
    };
    for (const q of runnerReqs) {
      const val = values[q.key];
      if (val === null || val === undefined) continue;
      const tA = t0 + between(0, 120) * MIN;
      if (q.type === 'file') {
        const file =
          q.key === 'runner_vehicle_photo'
            ? 'bike.jpg'
            : q.key === 'runner_licence'
              ? 'licence.jpg'
              : 'nin.jpg';
        // As for stalls: keep the draw, record the placeholder's real size.
        void between(140000, 950000);
        rKycAnswers.push({
          runner_id: r.id,
          requirement_key: q.key,
          value: { name: file, size: KYC_PLACEHOLDER.length, mime: KYC_PLACEHOLDER_MIME },
          file_path: `${r.id}/${q.key}/${file}`,
          updated_at: iso(tA),
        });
      } else
        rKycAnswers.push({
          runner_id: r.id,
          requirement_key: q.key,
          value: val,
          file_path: null,
          updated_at: iso(tA),
        });
      rAudit(
        r,
        'kyc.answer_saved',
        tA,
        { key: q.key, has_file: q.type === 'file' },
        { entity_type: 'kyc_requirement', entity_id: null },
      );
    }
    const submittedAt = r.kyc === 'submitted' ? NOW - between(2, 26) * HOUR : t0 + 3 * HOUR;
    rAudit(r, 'kyc.submitted', submittedAt, {
      answered: runnerReqs.length,
      required: runnerReqs.length,
    });
    rNotify(
      r,
      'kyc_submitted',
      'Your documents are with us',
      'We check new riders within a working day. You will get a message here the moment you are approved.',
      submittedAt + 2 * SEC,
      {},
      true,
    );
    if (r.kyc === 'approved') {
      const reviewedAt = submittedAt + between(3, 30) * HOUR;
      rKycRows.push({
        runner_id: r.id,
        status: 'approved',
        submitted_at: iso(submittedAt),
        reviewed_by: demoAdminId,
        reviewed_at: iso(reviewedAt),
        review_note: null,
        created_at: iso(t0),
      });
      rAudit(
        r,
        'kyc.approved',
        reviewedAt,
        { previous_status: 'submitted', note: null },
        { actor: demoAdminId },
      );
      rNotify(
        r,
        'kyc_approved',
        'You are approved to ride',
        'Go online on the Today screen and you will start receiving jobs.',
        reviewedAt,
        {},
        true,
      );
    } else {
      // approved_by_rpc / submitted / changes_requested are reviewed below through admin_review_runner_kyc
      rKycRows.push({
        runner_id: r.id,
        status: 'submitted',
        submitted_at: iso(submittedAt),
        created_at: iso(t0),
      });
    }
  }
  await insert('runner_kyc', rKycRows);
  await insert('runner_kyc_answers', rKycAnswers);
  const runnerKycPaths = rKycAnswers.filter((a) => a.file_path).map((a) => a.file_path);
  await uploadKycPlaceholders('runner-kyc', runnerKycPaths);
  const rReviewer = qa ?? ops;
  await rpc(rReviewer, 'admin_review_runner_kyc', {
    _runner_id: RUNNERS[5].id,
    _decision: 'approved',
  });
  await rpc(rReviewer, 'admin_review_runner_kyc', {
    _runner_id: RUNNERS[8].id,
    _decision: 'changes_requested',
    _note: 'Your licence photo is cut off at the bottom — send the whole card, in daylight.',
  });
  console.log(
    `✓ Know-Your-Runner: ${rKycRows.length} runner_kyc rows, ${rKycAnswers.length} answers; 1 approved + 1 changes_requested through admin_review_runner_kyc`,
  );

  // 10b. payouts through the real RPCs, so the ledger, the audit rows and the
  // fund reservation are all genuine. The weekly loop above deliberately leaves
  // riders with no open payout, because runner_request_payout refuses a second
  // one while any is still open.
  // The demo rider gets a paid one so /wallet and /payouts have real history for
  // the identity everyone signs in as, and no open one so the Withdraw button is
  // live. The other three states sit on riders you can reach with
  // `node scripts/qa/runner-login.mjs --who N`.
  const runnerPayoutPlan = [
    { i: DEMO_RUNNER, state: 'paid' },
    { i: 0, state: 'paid' },
    { i: 1, state: 'processing' },
    { i: 2, state: 'cancelled' },
    { i: 4, state: 'pending' },
  ];
  const runnerPayouts = [];
  for (const plan of runnerPayoutPlan) {
    const r = RUNNERS[plan.i];
    if (!r.bankAccount) continue;
    const [w] = await get(`wallets?user_id=eq.${r.id}&select=balance_kobo`);
    const amount = Math.floor((w.balance_kobo * 0.6) / 10000) * 10000;
    if (amount < 100000) continue;
    const rs = await signIn(r.email, r.password);
    const payout = await rpc(rs, 'runner_request_payout', {
      _amount_kobo: amount,
      _bank_account_id: r.bankAccount.id,
    });
    if (plan.state === 'cancelled')
      await rpc(rs, 'runner_cancel_payout', { _payout_id: payout.id });
    else if (plan.state !== 'pending' && qa) {
      await rpc(qa, 'admin_mark_payout', {
        _payout_id: payout.id,
        _status: 'processing',
        _external_ref: `TRF_${between(100000, 999999)}R`,
      });
      if (plan.state === 'paid')
        await rpc(qa, 'admin_mark_payout', { _payout_id: payout.id, _status: 'paid' });
    }
    runnerPayouts.push({ runner: r.name, amount, state: plan.state });
    rNotify(
      r,
      plan.state === 'paid' ? 'payout_paid' : 'payout_requested',
      plan.state === 'paid' ? 'Money sent' : 'Withdrawal requested',
      `₦${(amount / 100).toLocaleString('en-NG')} ${plan.state === 'paid' ? 'landed in' : 'is on its way to'} ${r.bankAccount.bank_name} ••••${String(r.bankAccount.account_number).slice(-4)}.`,
      NOW - between(20, 200) * MIN,
      {},
      plan.state === 'paid',
    );
  }
  console.log(
    `✓ ${runnerPayouts.length} runner payouts through the RPCs: ${runnerPayouts.map((p) => `${p.state} ₦${(p.amount / 100).toLocaleString('en-NG')}`).join(', ')}`,
  );

  // 10c. the rest of the rider audit trail + in-app notifications
  for (const r of RUNNERS) {
    const shifts = r.kyc === 'not_started' ? 3 : 12;
    for (let d = shifts; d >= 0; d--) {
      if (d > 0 && chance(0.15)) continue; // a day off
      const onT =
        d === 0
          ? Math.min(todayStart + between(6, 9) * HOUR, NOW - between(20, 180) * MIN)
          : at(d, between(6, 8), between(0, 55));
      if (onT > NOW) continue;
      rAudit(r, 'auth.login', onT - between(1, 5) * MIN, { method: 'otp' });
      rAudit(r, 'shift.online', onT, { from: 'offline', to: 'online' });
      if (d > 0)
        rAudit(r, 'shift.offline', at(d, between(17, 20), between(0, 55)), {
          from: 'online',
          to: 'offline',
        });
    }
    for (const b of runnerBankRows.filter((x) => x._runner === r && x.verified)) {
      rAudit(
        r,
        'bank_account.verified',
        new Date(b.created_at).getTime(),
        {
          bank_name: b.bank_name,
          account_last4: String(b.account_number).slice(-4),
          account_name: b.account_name,
          is_default: true,
        },
        { entity_type: 'bank_account', entity_id: b.id },
      );
    }
    if (Object.keys(r.prefs).length)
      rAudit(r, 'preferences.updated', NOW - between(2, 9) * DAY, {
        before: {},
        after: r.prefs,
        changed: Object.keys(r.prefs),
      });
  }
  for (const o of orders) {
    if (!o._runner) continue;
    const t0 = new Date(o.placed_at).getTime();
    if (o.status === 'delivered' && o.delivered_at) {
      const dAt = new Date(o.delivered_at).getTime();
      rAudit(
        o._runner,
        'offer.accepted',
        new Date(o.accepted_at ?? o.placed_at).getTime(),
        {
          order_id: o._id,
          order_ref: o._ref,
          earnings_kobo: o.delivery_fee_kobo + o.tip_kobo,
          attempt_number: 1,
        },
        { entity_type: 'offer', entity_id: null },
      );
      rAudit(
        o._runner,
        'delivery.picked_up',
        new Date(o.picked_up_at ?? dAt).getTime(),
        { order_ref: o._ref, vendor_id: o.vendor_id },
        { entity_type: 'order', entity_id: o._id },
      );
      rAudit(
        o._runner,
        'delivery.completed',
        dAt,
        {
          order_ref: o._ref,
          fee_kobo: o.delivery_fee_kobo,
          tip_kobo: o.tip_kobo,
          earnings_kobo: o.delivery_fee_kobo + o.tip_kobo,
          photo_path: o.delivery_photo_path,
          otp_checked: !!o._diaspora,
        },
        { entity_type: 'order', entity_id: o._id },
      );
      if (dAt >= NOW - 8 * HOUR || chance(0.05)) {
        rNotify(
          o._runner,
          'delivered',
          `₦${((o.delivery_fee_kobo + o.tip_kobo) / 100).toLocaleString('en-NG')} for ${o._ref}`,
          `Delivered to ${o._customer.name.split(' ')[0]}. ${o.tip_kobo > 0 ? `That includes a ₦${(o.tip_kobo / 100).toLocaleString('en-NG')} tip.` : 'Nice one.'}`,
          dAt + 4 * SEC,
          { order_id: o._id, order_ref: o._ref },
        );
      }
    }
    if (t0 >= NOW - 3 * HOUR && ['runner_accepted', 'picked_up', 'en_route'].includes(o.status)) {
      rNotify(
        o._runner,
        'offer_accepted',
        `You are on ${o._ref}`,
        `${o._vendor?.name ?? 'The pickup point'} → ${o.dropoff_label ?? 'the customer'}. ₦${(o.delivery_fee_kobo / 100).toLocaleString('en-NG')} for the trip.`,
        new Date(o.accepted_at ?? o.placed_at).getTime() + 2 * SEC,
        { order_id: o._id, order_ref: o._ref },
        false,
      );
    }
  }
  rNotify(
    RUNNERS[DEMO_RUNNER],
    'announcement',
    'Runner safety briefing — Thursday 7am',
    'Reflective vests at the Nkwo park. Attendance counts toward the weekly bonus.',
    NOW - 5 * HOUR,
    {},
    false,
  );
  // 10h. runner subscription plans (20260911000004). Five states so every branch
  // of runner_billing_resolve has something on screen: the free plan, both paid
  // plans, one that lapsed after its grace ran out, and one cancelled at period
  // end with days still on it. Riders 3, 4, 5, 8 and 9 stay off plans on
  // purpose — 3 is the QA rider on the platform default, 5 carries Chidi's
  // custom rate, 8 is exempt, 9 is suspended.
  const runnerPlans = Object.fromEntries(
    (await get('subscription_plans?select=id,code,price_kobo,interval&audience=eq.runner')).map(
      (p) => [p.code, p],
    ),
  );
  if (Object.keys(runnerPlans).length === 0) {
    console.log(
      '· no runner plans yet (20260911000004 not applied) — skipping runner subscriptions',
    );
  } else {
    const RUNNER_PLANS = [
      { i: 0, plan: 'runner_plus', status: 'active', startedDaysAgo: 12, paid: 3 },
      { i: 1, plan: 'runner_pro', status: 'active', startedDaysAgo: 4, paid: 2 },
      { i: 2, plan: 'runner_free', status: 'active', startedDaysAgo: 18, paid: 1 },
      // Deliberately NOT riders 3, 4, 6 or 8: those four are the fixtures
      // scripts/qa/runner-commission.test.sql builds its ladder on by display
      // name, and a seeded subscription on one of them collides with the row
      // that suite inserts. Rider 5 is out too — Chidi's per-rider custom rate
      // sits above a plan, so a lapse on that rider would demonstrate nothing.
      // 9 is the suspended rider, which pairs honestly with a lapsed plan: a
      // rider who stopped working and let it go.
      { i: 9, plan: 'runner_pro', status: 'expired', endedDaysAgo: 6, paid: 2 },
      {
        i: 7,
        plan: 'runner_plus',
        status: 'active',
        startedDaysAgo: 21,
        paid: 2,
        cancelAtPeriodEnd: true,
      },
    ];
    const rSubs = [],
      rSubPayments = [];
    for (const b of RUNNER_PLANS) {
      const r = RUNNERS[b.i];
      const plan = runnerPlans[b.plan];
      if (!r || !plan) continue;
      const periodEnd =
        b.status === 'expired'
          ? todayStart - b.endedDaysAgo * DAY + 9 * HOUR
          : todayStart - b.startedDaysAgo * DAY + 9 * HOUR + 30 * DAY;
      const periodStart = periodEnd - 30 * DAY;
      const firstStart = periodStart - Math.max((b.paid ?? 1) - 1, 0) * 30 * DAY;
      rSubs.push({
        runner_id: r.id,
        plan_id: plan.id,
        status: b.status,
        current_period_start: iso(periodStart),
        current_period_end: iso(periodEnd),
        cancel_at_period_end: !!b.cancelAtPeriodEnd,
        source: 'self',
        created_at: iso(firstStart),
        updated_at: iso(periodStart),
      });
      // A free plan is never charged, so it gets no payment rows at all.
      for (let k = (plan.price_kobo > 0 ? (b.paid ?? 0) : 0) - 1; k >= 0; k--) {
        const ps = periodStart - k * 30 * DAY,
          pe = periodEnd - k * 30 * DAY;
        const ref = `sub_${r.id.slice(0, 8)}_${plan.code}_${ps}`;
        rSubPayments.push({
          runner_id: r.id,
          plan_id: plan.id,
          amount_kobo: plan.price_kobo,
          currency: 'NGN',
          provider: 'paystack',
          provider_ref: ref,
          status: 'paid',
          period_start: iso(ps),
          period_end: iso(pe),
          paid_at: iso(ps),
          raw: {
            provider: 'paystack',
            channel: pick(['card', 'bank_transfer', 'ussd']),
            via: k === 0 ? 'billing-verify' : 'paystack-webhook',
          },
          created_at: iso(ps),
          _runner: r.id,
        });
        rAudit(
          r,
          'plan.checkout_started',
          ps - 3 * MIN,
          { plan_code: plan.code, amount_kobo: plan.price_kobo, reference: ref },
          { entity_type: 'subscription_plan', entity_id: plan.id },
        );
        rAudit(
          r,
          'plan.subscribed',
          ps,
          {
            reference: ref,
            plan_code: plan.code,
            amount_kobo: plan.price_kobo,
            period_start: iso(ps),
            period_end: iso(pe),
          },
          { actor: null, entity_type: 'subscription', entity_id: null },
        );
        rNotify(
          r,
          'plan_active',
          `${plan.code === 'runner_pro' ? 'Runner Pro' : 'Runner Plus'} is active`,
          `Payment received. Your plan runs until ${new Date(pe).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' })}.`,
          ps + 2 * SEC,
          {},
          k > 0 ? true : null,
        );
      }
      if (b.status === 'expired') {
        rAudit(
          r,
          'plan.past_due',
          periodEnd + HOUR,
          { grace_days: 3 },
          { actor: null, entity_type: 'subscription', entity_id: null },
        );
        rAudit(
          r,
          'plan.expired',
          periodEnd + 3 * DAY + HOUR,
          { grace_days: 3 },
          { actor: null, entity_type: 'subscription', entity_id: null },
        );
        rNotify(
          r,
          'plan_past_due',
          'Payment due',
          'Your plan period ended. Pay within 3 days to keep your rate. Nothing has changed yet.',
          periodEnd + HOUR,
          {},
          true,
        );
        // The lapse copy names nothing the rider has lost that they have not
        // actually lost: the basics are never gated (runner__never_gated).
        rNotify(
          r,
          'plan_expired',
          'Plan lapsed',
          'Your plan ended and you are back on the standard rate. Your wallet, payouts, ratings and trip history are not affected. Renew in Money to get your rate back.',
          periodEnd + 3 * DAY + HOUR,
          {},
          true,
        );
      }
      if (b.cancelAtPeriodEnd) {
        rAudit(
          r,
          'plan.cancelled',
          NOW - 2 * DAY,
          { plan_id: plan.id, plan_code: plan.code, scheduled: true, ends_at: iso(periodEnd) },
          { entity_type: 'subscription', entity_id: null },
        );
        rNotify(
          r,
          'plan_cancel_scheduled',
          `Plan ends ${new Date(periodEnd).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' })}`,
          `It will not renew. You keep your ${plan.code === 'runner_pro' ? 'Runner Pro' : 'Runner Plus'} rate and every plan feature until then.`,
          NOW - 2 * DAY,
          {},
          false,
        );
      }
    }
    const insertedRSubs = await insert('runner_subscriptions', rSubs, {
      returning: true,
      select: 'id,runner_id',
    });
    const rSubIdByRunner = Object.fromEntries(insertedRSubs.map((x) => [x.runner_id, x.id]));
    await insert(
      'subscription_payments',
      rSubPayments.map(({ _runner, ...x }) => ({
        ...x,
        runner_subscription_id: rSubIdByRunner[_runner] ?? null,
      })),
    );
    console.log(
      `\u2713 runner plans: ${insertedRSubs.length} subscriptions (free, plus, pro, lapsed, cancelled-at-period-end), ${rSubPayments.length} payments`,
    );
  }

  runnerAudit.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  await insert('runner_audit_log', runnerAudit);
  await insert('notification_log', runnerNotifs);
  console.log(
    `✓ ${runnerAudit.length} runner audit rows, ${runnerNotifs.length} runner in-app notifications (${runnerNotifs.filter((n) => n.read_at).length} read)`,
  );

  // 10d. delivery OTPs. Every diaspora order carries one for real; the live
  // en-route order gets the same code so the delivery screen's OTP path can be
  // demonstrated. The hash is bcrypt, written by the same function
  // runner_confirm_delivery reads it with.
  const DEMO_OTP = '4417';
  const otpHash = await rest('rpc/runner__hash_otp', {
    method: 'POST',
    body: JSON.stringify({ _otp: DEMO_OTP }),
  });
  const otpOrders = orders.filter((o) => o._diaspora || (o.status === 'en_route' && o._runner));
  for (const o of otpOrders)
    await patch('orders', `id=eq.${o._id}`, { delivery_otp_hash: otpHash });
  console.log(
    `✓ delivery OTP ${DEMO_OTP} on ${otpOrders.length} orders (every diaspora order + the live en-route one)`,
  );

  // ---- 10e. re-time the two "awaiting vendor" orders against the clock as it stands NOW,
  // not as it stood when the script started. A full run makes thousands of sequential
  // REST calls (order children, payouts, wallet ledger, KYC, billing, attendance, vendor
  // audit, notifications…) and can easily take several minutes — long enough that
  // NOW-1min / NOW-2min from the top of the script is already past the 5-minute vendor
  // accept window by the time these rows would be screenshotted, so the every-minute
  // auto-decline cron eats them before anyone sees them (seen in practice: both orders
  // were `cancelled_by_vendor` / "Vendor did not accept in time" within a minute of a run
  // that took ~5 minutes end to end). Re-stamping as the last write, against a freshly
  // captured timestamp, keeps the buffer honest regardless of how long the rest took.
  const freshNow = Date.now();
  const freshTimes = [freshNow - 1 * MIN, freshNow - 2 * MIN];
  for (const [i, o] of [live[0], live[1]].entries()) {
    const t = iso(freshTimes[i]);
    // undo the cron if it already fired on this order during the run (harmless no-op otherwise)
    await rest(`wallet_transactions?related_order_id=eq.${o._id}&type=eq.refund`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
    await rest(
      `order_events?order_id=eq.${o._id}&type=in.(vendor_declined,cancelled_by_vendor,refunded)`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
    );
    await rest(
      `notification_log?related_order_id=eq.${o._id}&template_key=in.(order_declined,order_auto_declined)`,
      { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
    );
    await patch('orders', `id=eq.${o._id}`, {
      status: 'vendor_pending',
      placed_at: t,
      created_at: t,
      updated_at: t,
      cancelled_at: null,
      cancel_reason: null,
    });
    await patch('order_events', `order_id=eq.${o._id}&type=eq.created`, { created_at: t });
    await patch('notification_log', `related_order_id=eq.${o._id}&template_key=eq.order_placed`, {
      created_at: t,
      sent_at: t,
    });
  }
  console.log(
    `✓ re-timed the 2 awaiting-vendor orders to ${new Date(freshTimes[0]).toISOString()} / ${new Date(freshTimes[1]).toISOString()} (last write, right before exit)`,
  );

  // ---- 10f. THE LAST WRITE: re-arm the live offers.
  // A pending offer built at the top of this script expires
  // dispatch.offer_ttl_seconds (15-20 s) after a NOW captured minutes ago, so by
  // the time the script exits every one of them is dead and the offer takeover
  // has nothing to show. They are re-stamped here, against a clock read after
  // everything else has finished, and given a deliberately generous window: a
  // real offer is 20 seconds, which is right for a rider on a bike and useless
  // for a reviewer who has to open a browser first. The countdown ring still
  // counts down, it just does not die before the page paints. Run
  // `node scripts/qa/runner-offer.mjs` any time to mint a fresh one at the real
  // TTL, or `--ttl 600` for another long one.
  const DEMO_OFFER_TTL_SECONDS = 600;
  const offerNow = Date.now();
  const offerOrder = live[4];
  await patch('orders', `id=eq.${offerOrder._id}`, {
    status: 'runner_offered',
    runner_id: null,
    accepted_at: null,
    placed_at: iso(offerNow - 26 * MIN),
    ready_at: iso(offerNow - 3 * MIN),
    updated_at: iso(offerNow),
  });
  const liveOffers = await get(`runner_offers?order_id=eq.${offerOrder._id}&select=id,runner_id`);
  for (const f of liveOffers) {
    await patch('runner_offers', `id=eq.${f.id}`, {
      status: 'pending',
      responded_at: null,
      offered_at: iso(offerNow - 2 * SEC),
      expires_at: iso(offerNow + DEMO_OFFER_TTL_SECONDS * SEC),
    });
  }
  // and make sure the riders holding them are online and free
  for (const f of liveOffers) {
    await patch('runner_status', `user_id=eq.${f.runner_id}`, {
      status: 'online',
      online_since: iso(offerNow - 3 * HOUR),
      last_seen_at: iso(offerNow - between(4, 20) * SEC),
    });
  }
  console.log(
    `✓ re-armed ${liveOffers.length} live offers on ${offerOrder._ref}, expiring ${new Date(offerNow + DEMO_OFFER_TTL_SECONDS * SEC).toISOString()} (${DEMO_OFFER_TTL_SECONDS}s from the very last write)`,
  );

  // ---- 10g. QA credentials for the runner harness (git-ignored .qa/).
  const demoRunner = RUNNERS[DEMO_RUNNER];
  // read the live status rather than runnerState(i): rider 9 was suspended
  // through admin_set_runner_status after that mapping was written.
  const liveStatus = Object.fromEntries(
    (await get('runner_status?select=user_id,status')).map((r) => [r.user_id, r.status]),
  );
  mkdirSync(resolve(root, '.qa'), { recursive: true });
  writeFileSync(
    resolve(root, '.qa/runner-credentials.json'),
    JSON.stringify(
      {
        runner_id: demoRunner.id,
        runner_name: demoRunner.name,
        phone: demoRunner.phone,
        email: demoRunner.email,
        password: demoRunner.password,
        delivery_otp: DEMO_OTP,
        live_offer_order_ref: offerOrder._ref,
        live_offer_expires_at: iso(offerNow + DEMO_OFFER_TTL_SECONDS * SEC),
        note: 'QA identity of the demo runner (online, KYC approved, one verified bank account, two live offers waiting). Phone OTP is disabled on the project; sign in with email+password through GoTrue and inject the session cookies — see scripts/qa/runner-login.mjs. delivery_otp is the code every diaspora order and the live en-route order expects. Rewritten by every `pnpm db:seed:demo` run.',
        others: RUNNERS.filter((r) => r !== demoRunner).map((r, i) => ({
          runner_id: r.id,
          name: r.name,
          phone: r.phone,
          email: r.email,
          password: r.password,
          state: `${liveStatus[r.id] ?? runnerState(RUNNERS.indexOf(r))} · kyc ${r.kyc.replace('_by_rpc', '')} · bank ${r.bank}`,
        })),
      },
      null,
      2,
    ) + '\n',
  );
  console.log(
    `✓ wrote .qa/runner-credentials.json (demo runner ${demoRunner.name}, ${demoRunner.phone}, ${demoRunner.email}; ${RUNNERS.length - 1} others)`,
  );

  // ---- 10h. cash on delivery and the debt ledger (20260911000005) ----------
  // One rider carrying real debt, one blocked at the ceiling, one switched on
  // for cash with a clean slate — so the rider app has a debt surface to show
  // and the admin has a cash page that is not empty.
  //
  // The work is `debt__seed_demo()`, in the migration, because it replays real
  // settled orders through seam 5 (turning runner.cash_enabled on inside its
  // own transaction and back off before it commits) rather than writing ledger
  // rows by hand. Demo data manufactured by a different code path from the real
  // one proves nothing about the real one. Idempotent, and silent on a database
  // where the migration has not landed yet.
  const hasDebtLedger = await get('runners?select=debt_kobo&limit=1')
    .then(() => true)
    .catch(() => false);
  if (!hasDebtLedger) {
    console.log('· runners.debt_kobo not present yet — skipping the cash/debt demo data');
  } else {
    const seeded = await rest('rpc/debt__seed_demo', { method: 'POST', body: '{}' });
    if (seeded?.skipped) {
      console.log(`· cash/debt demo data skipped (${seeded.reason})`);
    } else {
      const riders = seeded?.riders ?? [];
      console.log(
        `✓ cash & debt: ${seeded?.cash_orders ?? 0} settled orders retold as cash across ${riders.length} riders — ` +
          riders
            .map((r) => `${r.role} ₦${(Number(r.debt_kobo) / 100).toLocaleString('en-NG')}`)
            .join(', '),
      );
      console.log(
        `  runner.cash_enabled is ${seeded?.cash_enabled_after} — cash is built, seeded and tested, and ships switched off`,
      );
    }
  }

  // ---- 10i. runner scores and grades (money build, Ngozi) -------------------
  // Nothing above writes a grade. Every rider's history goes in first — offers
  // taken and refused with reasons and response times, jobs finished and handed
  // back, ETAs met and missed, stars, trips inside the window — and then the
  // real RPC is asked what it adds up to. A seeded grade would prove the seed
  // works; this proves the score does.
  const scoreRun = await rest('rpc/runner_score_recompute_all', { method: 'POST', body: '{}' });
  const scored = await get(
    'runners?select=user_id,score,grade,trips_count,score_breakdown&order=score.desc',
  );
  const runnerName = Object.fromEntries(RUNNERS.map((r) => [r.id, r.name]));
  const gradeMix = {};
  console.log(
    `\n✓ runner_score_recompute_all: ${scoreRun?.runners ?? 0} riders in ${scoreRun?.took_ms ?? '?'} ms`,
  );
  for (const r of scored) {
    const i = RUNNERS.findIndex((x) => x.id === r.user_id);
    const b = r.score_breakdown ?? {};
    const eff = b.grade_floor?.applied ? `${b.effective_grade} (grace)` : r.grade;
    gradeMix[eff] = (gradeMix[eff] ?? 0) + 1;
    const want = RUNNER_PROFILE[i]?.want ?? '?';
    const ok =
      want === 'grace' || want === 'new' ? b.grade_floor?.applied === true : r.grade === want;
    console.log(
      `  ${ok ? ' ' : '!'} ${String(runnerName[r.user_id] ?? r.user_id).padEnd(18)} score ${String(r.score).padStart(3)} · ${String(eff).padEnd(16)} · ${String(b.trips_in_window ?? 0).padStart(2)} trips in window · wanted ${want}`,
    );
  }
  console.log('Grade mix:', JSON.stringify(gradeMix));
  const gradeSpread = new Set(scored.map((r) => r.grade));
  if (!['bronze', 'silver', 'gold', 'platinum'].every((g) => gradeSpread.has(g))) {
    console.warn(`! the demo riders no longer cover every grade (${[...gradeSpread].join(', ')}).
  A database where everyone is the same grade proves nothing about a ranking whose job is
  telling riders apart. Adjust RUNNER_PROFILE (share / accept / ontime / stars / bail) until
  the spread comes back; the thresholds are in docs/money-build/01-DESIGN.md §4.2.`);
  }

  // ---- summary --------------------------------------------------------------------------
  const tables = [
    'orders',
    'order_events',
    'dispatch_events',
    'runner_offers',
    'vendors',
    'menu_items',
    'inventory_items',
    'runners',
    'payment_intents',
    'payouts',
    'wallet_transactions',
    'referrals',
    'notification_log',
    'audit_log',
    'announcements',
    'admin_settings_pending',
    'ratings',
    'tips',
    'vendor_audit_log',
    'vendor_attendance_events',
    'vendor_kyc',
    'vendor_kyc_answers',
    'vendor_subscriptions',
    'subscription_payments',
    'vendor_billing_overrides',
    'vendor_feature_overrides',
    'vendor_bank_accounts',
    'runner_audit_log',
    'runner_kyc',
    'runner_kyc_answers',
    'runner_bank_accounts',
    'runner_locations',
    'platform_ledger',
    ...(hasDebtLedger ? ['runner_debt_ledger'] : []),
  ];
  const counts = {};
  for (const t of tables) counts[t] = await count(t);
  const byStatus = await get('orders?select=status');
  const mix = byStatus.reduce((m, o) => ((m[o.status] = (m[o.status] ?? 0) + 1), m), {});
  const drift = await count('admin_wallet_recon', 'has_drift=eq.true');
  console.log('\nTotals:', JSON.stringify(counts));
  console.log('Order mix:', JSON.stringify(mix));
  console.log(`Wallets with drift: ${drift} (expected 3)`);
  const settlement = await get('admin_settlement_recon?select=balanced');
  const unbalanced = settlement.filter((s) => !s.balanced).length;
  const platformNet = (await get('admin_platform_ledger_recon?select=source,net_kobo')).reduce(
    (m, r) => ((m[r.source] = Number(r.net_kobo)), m),
    {},
  );
  console.log(
    `Settlement check: ${settlement.length - unbalanced}/${settlement.length} delivered orders balanced${unbalanced ? ` — ${unbalanced} UNBALANCED` : ''}`,
  );
  console.log(`Platform income by source (kobo): ${JSON.stringify(platformNet)}`);
  const kycMix = (await get('vendor_kyc?select=status')).reduce(
    (m, k) => ((m[k.status] = (m[k.status] ?? 0) + 1), m),
    {},
  );
  const billingMix = {};
  for (const v of VENDORS) {
    const [b] = await rest('rpc/vendor_billing_resolve', {
      method: 'POST',
      body: JSON.stringify({ _vendor_id: v.id }),
    });
    const k = `${b.mode}/${b.status}`;
    billingMix[k] = (billingMix[k] ?? 0) + 1;
  }
  console.log('KYC mix (vendor):', JSON.stringify(kycMix));
  const rKycMix = (await get('runner_kyc?select=status')).reduce(
    (m, k) => ((m[k.status] = (m[k.status] ?? 0) + 1), m),
    {},
  );
  const rStatusMix = (await get('runner_status?select=status')).reduce(
    (m, k) => ((m[k.status] = (m[k.status] ?? 0) + 1), m),
    {},
  );
  const rPayoutMix = (
    await get(`payouts?user_id=in.(${RUNNERS.map((r) => r.id).join(',')})&select=status`)
  ).reduce((m, p) => ((m[p.status] = (m[p.status] ?? 0) + 1), m), {});
  const rTrips = (
    await get(
      `orders?status=eq.delivered&runner_id=in.(${RUNNERS.map((r) => r.id).join(',')})&select=runner_id`,
    )
  ).length;
  const livePending = (
    await get(`runner_offers?status=eq.pending&expires_at=gt.${iso(Date.now())}&select=id`)
  ).length;
  console.log('KYC mix (runner):', JSON.stringify(rKycMix));
  console.log(
    'Runner status mix:',
    JSON.stringify(rStatusMix),
    '· runner payouts:',
    JSON.stringify(rPayoutMix),
  );
  console.log(
    `Delivered trips across the 10 runners: ${rTrips} · live unexpired offers right now: ${livePending}`,
  );
  console.log('Billing mix (mode/effective status):', JSON.stringify(billingMix));
  console.log(
    '\nOpen the admin — every page is populated. `--reset` to wipe and reseed (the demo admin above is removed with the rest).',
  );
}

main().catch((e) => {
  console.error('✗', e.message);
  process.exit(1);
});
