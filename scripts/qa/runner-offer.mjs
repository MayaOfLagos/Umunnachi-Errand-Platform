#!/usr/bin/env node
/**
 * QA harness — put a live offer in front of the demo runner, right now.
 *
 *   node scripts/qa/runner-offer.mjs                 # 120s window, the demo rider
 *   node scripts/qa/runner-offer.mjs --ttl 20        # the real dispatch TTL
 *   node scripts/qa/runner-offer.mjs --who 2         # another seeded rider (index into `others`)
 *   node scripts/qa/runner-offer.mjs --clear         # expire every pending offer for that rider
 *
 * Why this exists: a dispatch offer lives for `dispatch.offer_ttl_seconds`
 * (20 seconds), which is right for a rider on a bike and useless for anyone
 * testing the offer takeover — it is dead before the page paints. The seed
 * re-arms two offers as its very last write, but the moment you answer or
 * decline them they are gone and re-seeding to get another is absurd. This mints
 * a fresh one against a `ready_for_pickup` order in a couple of seconds.
 *
 * It writes `runner_offers` directly with the service-role key, which is exactly
 * what the dispatch-order Edge Function does; the RUNNER side still goes through
 * runner_respond_to_offer, so the code path you are testing is the real one.
 *
 * Reads `.env.local` and `.qa/runner-credentials.json` at the repo root.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: {
    ttl: { type: 'string', default: '120' },
    who: { type: 'string', default: '0' },
    order: { type: 'string' },
    creds: { type: 'string', default: '.qa/runner-credentials.json' },
    clear: { type: 'boolean', default: false },
  },
  strict: true,
});

function loadEnv(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
const env = { ...loadEnv(resolve(root, '.env.local')), ...process.env };
const SB = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB || !KEY) {
  console.error('✗ NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing (.env.local).');
  process.exit(1);
}
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

async function rest(path, init = {}) {
  const res = await fetch(`${SB}/rest/v1/${path}`, {
    ...init,
    headers: { ...H, ...(init.headers ?? {}) },
  });
  const text = await res.text();
  if (!res.ok)
    throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

const credsPath = resolve(root, args.creds);
if (!existsSync(credsPath)) {
  console.error(`✗ No credentials at ${credsPath}. Run \`pnpm db:seed:demo --reset\` first.`);
  process.exit(1);
}
const file = JSON.parse(readFileSync(credsPath, 'utf8'));
const who = Number(args.who);
const rider = who === 0 ? file : (file.others ?? [])[who - 1];
if (!rider?.runner_id) {
  console.error(`✗ no rider at --who ${who}.`);
  process.exit(1);
}
const riderId = rider.runner_id;
const riderName = rider.runner_name ?? rider.name;

if (args.clear) {
  const open = await rest(`runner_offers?runner_id=eq.${riderId}&status=eq.pending&select=id`);
  for (const o of open) {
    await rest(`runner_offers?id=eq.${o.id}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'expired', responded_at: new Date().toISOString() }),
    });
  }
  console.log(`✓ expired ${open.length} pending offer(s) for ${riderName}`);
  process.exit(0);
}

// The rider must be online and free, or runner_respond_to_offer will refuse.
const [status] = await rest(`runner_status?user_id=eq.${riderId}&select=status`);
const [active] = await rest(
  `orders?runner_id=eq.${riderId}&status=in.(runner_accepted,picked_up,en_route)&select=ref&limit=1`,
);
if (active) {
  console.error(
    `✗ ${riderName} is already carrying ${active.ref}. Finish or reassign it first — a rider may only hold one delivery.`,
  );
  process.exit(1);
}
if (!status || !['online', 'on_delivery'].includes(status.status)) {
  await rest(`runner_status?user_id=eq.${riderId}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      status: 'online',
      online_since: new Date(Date.now() - 3600e3).toISOString(),
      last_seen_at: new Date().toISOString(),
    }),
  });
  console.log(`• ${riderName} was ${status?.status ?? 'unknown'} — put online`);
}

// A real order that is packed and waiting for someone.
let order;
if (args.order) {
  [order] = await rest(
    `orders?ref=eq.${args.order}&select=id,ref,status,delivery_fee_kobo,tip_kobo`,
  );
  if (!order) {
    console.error(`✗ no order ${args.order}.`);
    process.exit(1);
  }
} else {
  [order] = await rest(
    'orders?status=in.(ready_for_pickup,runner_offered)&runner_id=is.null&select=id,ref,status,delivery_fee_kobo,tip_kobo&order=ready_at.desc&limit=1',
  );
  if (!order) {
    console.error(
      '✗ no ready_for_pickup order without a runner. Move one there in the vendor app, or pass --order <REF>.',
    );
    process.exit(1);
  }
}

const ttl = Math.max(5, Number(args.ttl) || 120);
const now = Date.now();
const row = {
  order_id: order.id,
  runner_id: riderId,
  status: 'pending',
  offered_at: new Date(now).toISOString(),
  responded_at: null,
  expires_at: new Date(now + ttl * 1000).toISOString(),
  distance_meters: 400 + Math.floor(Math.random() * 1800),
  attempt_number: 1,
  radius_km: 3,
};

const [existing] = await rest(
  `runner_offers?order_id=eq.${order.id}&runner_id=eq.${riderId}&select=id`,
);
if (existing) {
  await rest(`runner_offers?id=eq.${existing.id}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(row),
  });
} else {
  await rest('runner_offers', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify([row]),
  });
}
// Keep the order dispatchable: runner_respond_to_offer only accepts one that is
// still ready_for_pickup or runner_offered with no runner on it.
await rest(`orders?id=eq.${order.id}`, {
  method: 'PATCH',
  headers: { Prefer: 'return=minimal' },
  body: JSON.stringify({
    status: 'runner_offered',
    runner_id: null,
    accepted_at: null,
    ready_at: new Date(now - 120e3).toISOString(),
    updated_at: new Date(now).toISOString(),
  }),
});

const fee = (order.delivery_fee_kobo + order.tip_kobo) / 100;
console.log(
  `✓ ${riderName} has a live offer on ${order.ref} — ₦${fee.toLocaleString('en-NG')}, ${ttl}s, expires ${new Date(now + ttl * 1000).toISOString()}`,
);
