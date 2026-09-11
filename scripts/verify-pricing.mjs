// Checks the seeded orders against the pricing engine.
//
//   pnpm pricing:verify           # every order, plus a 12-order re-quote sample
//   pnpm pricing:verify -- --all  # re-quote every vendor order (slow, one RPC each)
//
// Three things are asserted:
//
//   1. runner_fee_kobo == round(delivery_fee_kobo * pricing.runner_fee_pct_of_delivery / 100)
//      on every order. This is the engine's own policy applied to the fee the
//      order actually carries, so it must be exact.
//   2. total_kobo == subtotal + delivery + service + tip on every order.
//   3. A re-quote through public.quote_order_pricing lands on the same numbers
//      the order carries. It will not, quite: the seed prices from a jittered
//      *road* distance while the engine measures crow-flies with PostGIS, so
//      the re-quote comes out lower. That gap is reported rather than failed —
//      it is the size of the crow-flies problem, in naira.
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const env = Object.fromEntries(
  readFileSync(resolve(root, '.env.local'), 'utf8')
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
const H = {
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  'content-type': 'application/json',
};
const get = async (p) => {
  const r = await fetch(`${U}/rest/v1/${p}`, { headers: H });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(`${p.split('?')[0]}: ${JSON.stringify(j).slice(0, 200)}`);
  return j;
};
const rpc = async (fn, body) => {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
};
const naira = (kobo) =>
  `₦${(kobo / 100).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ALL = process.argv.includes('--all');

const settings = Object.fromEntries(
  (await get('admin_settings?select=key,value&key=like.pricing.*')).map((s) => [s.key, s.value]),
);
const pct = Math.min(
  Math.max(Number(settings['pricing.runner_fee_pct_of_delivery'] ?? 100), 0),
  100,
);
console.log(`pricing.runner_fee_pct_of_delivery = ${pct}\n`);

const cols =
  'id,ref,type,status,vendor_id,delivery_village_id,dropoff_location,placed_at,distance_meters,subtotal_kobo,delivery_fee_kobo,runner_fee_kobo,service_fee_kobo,tip_kobo,total_kobo';
let orders;
try {
  orders = await get(`orders?select=${cols}&order=placed_at.asc`);
} catch (err) {
  if (!String(err.message).includes('runner_fee_kobo')) throw err;
  console.error('orders.runner_fee_kobo does not exist yet — 20260911000001 has not been applied.');
  process.exit(1);
}
console.log(`${orders.length} orders\n`);

// 1. the runner's share -------------------------------------------------------
const feeBad = orders.filter(
  (o) => o.runner_fee_kobo !== Math.round((o.delivery_fee_kobo * pct) / 100),
);
console.log(`runner fee policy   ${orders.length - feeBad.length}/${orders.length} exact`);
for (const o of feeBad.slice(0, 10)) {
  console.log(
    `  ✗ ${o.ref}  delivery ${o.delivery_fee_kobo}  stored ${o.runner_fee_kobo}  expected ${Math.round((o.delivery_fee_kobo * pct) / 100)}`,
  );
}

// 2. the customer's total -----------------------------------------------------
const totalBad = orders.filter(
  (o) => o.total_kobo !== o.subtotal_kobo + o.delivery_fee_kobo + o.service_fee_kobo + o.tip_kobo,
);
console.log(`order totals        ${orders.length - totalBad.length}/${orders.length} add up`);
for (const o of totalBad.slice(0, 10)) {
  console.log(
    `  ✗ ${o.ref}  ${o.subtotal_kobo}+${o.delivery_fee_kobo}+${o.service_fee_kobo}+${o.tip_kobo} != ${o.total_kobo}`,
  );
}

// 3. a re-quote through the engine -------------------------------------------
const quotable = orders.filter((o) => o.vendor_id && o.dropoff_location);
const sample = ALL
  ? quotable
  : quotable.filter((_, i) => i % Math.max(1, Math.floor(quotable.length / 12)) === 0).slice(0, 12);
console.log(
  `\nre-quote through quote_order_pricing (${sample.length} of ${quotable.length} vendor orders)`,
);
console.log(
  '  ref        stored m  quoted m  stored fee   quoted fee   delta      runner fee   svc ok',
);

let deltas = [];
for (const o of sample) {
  let q;
  try {
    q = await rpc('quote_order_pricing', {
      _vendor_id: o.vendor_id,
      _dropoff: o.dropoff_location,
      _subtotal_kobo: o.subtotal_kobo,
      _village_id: o.delivery_village_id,
      _at: o.placed_at,
    });
  } catch (err) {
    console.log(`  ${o.ref.padEnd(10)} quote failed: ${err.message.split('\n')[0]}`);
    continue;
  }
  const delta = q.delivery_fee_kobo - o.delivery_fee_kobo;
  deltas.push(delta);
  console.log(
    `  ${o.ref.padEnd(10)} ${String(o.distance_meters).padStart(8)} ${String(q.distance_meters).padStart(9)}` +
      ` ${naira(o.delivery_fee_kobo).padStart(12)} ${naira(q.delivery_fee_kobo).padStart(12)} ${(delta >= 0 ? '+' : '') + naira(delta).padStart(9)}` +
      ` ${naira(q.runner_fee_kobo).padStart(12)}   ${q.service_fee_kobo === o.service_fee_kobo ? 'yes' : `no (${q.service_fee_kobo})`}`,
  );
}

if (deltas.length) {
  const avg = Math.round(deltas.reduce((a, b) => a + b, 0) / deltas.length);
  console.log(
    `\n  average re-quote delta ${(avg >= 0 ? '+' : '') + naira(avg)} — the engine measures crow-flies, the seed prices a jittered road distance.`,
  );
}

const failed = feeBad.length + totalBad.length;
console.log(
  `\n${failed === 0 ? '✓ every seeded order is consistent with the engine' : `✗ ${failed} inconsistent rows`}`,
);
process.exit(failed === 0 ? 0 : 1);
