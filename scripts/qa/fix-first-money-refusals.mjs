/**
 * Fix-first build, Money — the two new refusals, proven as the real actor
 * through PostgREST with that actor's own JWT.
 *
 *   node scripts/qa/fix-first-money-refusals.mjs
 *
 * F7  `vendor_respond_to_order('accept')` by the owner of a stall whose KYC is
 *     not approved raises `feature_locked` (hint `orders`) and writes nothing.
 * F5  `admin_resolve_dispute(outcome => 'delivered')` by an admin on a disputed
 *     order that never went through settlement raises `dispute_never_settled`
 *     and writes nothing.
 *
 * Both refusals raise before any write, so neither leaves anything behind. The
 * one precondition the F7 probe needs — an order of that stall sitting at
 * `vendor_pending` — does not exist on the live database (the stall is closed),
 * so the probe moves one of the stall's own orders to `vendor_pending` with
 * `placed_at = now()` through the service role and puts both columns back in a
 * `finally`. `placed_at = now()` keeps `orders_auto_decline_stale`, which runs
 * every minute and only takes orders older than its timeout, away from it.
 *
 * The positive paths (decline still works; a settled dispute still resolves as
 * delivered; an approved stall still accepts) are proven in the rolled-back SQL
 * files, and an approved stall accepting through REST is step 6 of
 * `loop-end-to-end.mjs`.
 */
import { readFileSync } from 'node:fs';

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
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { ok: r.ok, status: r.status, body };
}

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};
const counts = async (orderId) => ({
  events: (await get(`order_events?select=id&order_id=eq.${orderId}`)).length,
  wallet: (await get(`wallet_transactions?select=id&related_order_id=eq.${orderId}`)).length,
  ledger: (await get(`platform_ledger?select=id&related_order_id=eq.${orderId}`)).length,
});

(async () => {
  // ---- F7 --------------------------------------------------------------------
  console.log('\nF7 · accept on a stall whose KYC is not approved — as its owner');
  const vendFile = JSON.parse(readFileSync('.qa/vendor-credentials.json', 'utf8'));
  const all = [vendFile, ...(vendFile.others ?? [])];
  const kyc = await get('vendor_kyc?select=vendor_id,status');
  const vendors = await get('vendors?select=id,name,is_verified');
  const target = all.find((c) => {
    const k = kyc.find((x) => x.vendor_id === c.vendor_id);
    const v = vendors.find((x) => x.id === c.vendor_id);
    return v && !v.is_verified && k && k.status !== 'approved';
  });
  if (!target) throw new Error('no unapproved stall with a QA login');
  const k = kyc.find((x) => x.vendor_id === target.vendor_id);
  console.log(`   ${target.vendor_name} (KYC ${k.status})`);

  // Never a delivered order: putting `delivered` back fires
  // `orders_runner_score_on_delivery`, which recomputes that rider's score. The
  // first run of this script (2026-09-16, E14377) did exactly that — a recompute
  // from unchanged data, harmless, and avoidable.
  const [order] = await get(
    `orders?select=id,ref,status,placed_at&vendor_id=eq.${target.vendor_id}&status=neq.delivered&order=placed_at.desc&limit=1`,
  );
  if (!order) throw new Error(`${target.vendor_name} has no orders to probe with`);

  const ownerTok = await signIn(target.email, target.password);
  try {
    await patch('orders', `id=eq.${order.id}`, {
      status: 'vendor_pending',
      placed_at: new Date().toISOString(),
    });
    const before = await counts(order.id);
    const res = await rpcAs(ownerTok, 'vendor_respond_to_order', {
      _order_id: order.id,
      _action: 'accept',
    });
    const after = await counts(order.id);
    const [now] = await get(`orders?select=status&id=eq.${order.id}`);
    check(
      !res.ok && res.body?.message === 'feature_locked' && res.body?.hint === 'orders',
      `vendor_respond_to_order(accept) on ${order.ref} is refused`,
      `HTTP ${res.status} ${JSON.stringify(res.body)}`,
    );
    check(
      now.status === 'vendor_pending' &&
        before.events === after.events &&
        before.wallet === after.wallet &&
        before.ledger === after.ledger,
      'nothing was written',
      `status=${now.status}, events ${before.events}->${after.events}, wallet ${before.wallet}->${after.wallet}, ledger ${before.ledger}->${after.ledger}`,
    );
  } finally {
    await patch('orders', `id=eq.${order.id}`, {
      status: order.status,
      placed_at: order.placed_at,
    });
    const [restored] = await get(`orders?select=status,placed_at&id=eq.${order.id}`);
    check(
      restored.status === order.status &&
        new Date(restored.placed_at).getTime() === new Date(order.placed_at).getTime(),
      `${order.ref} put back as it was`,
      `status=${restored.status}`,
    );
  }

  // ---- F5 --------------------------------------------------------------------
  console.log('\nF5 · resolve a never-settled dispute as delivered — as an admin');
  const adminCreds = JSON.parse(readFileSync('.qa/credentials.json', 'utf8'));
  const adminTok = await signIn(adminCreds.email, adminCreds.password);
  const disputed = await get('orders?select=id,ref&status=eq.disputed&limit=50');
  let never = null;
  for (const d of disputed) {
    const ev = await get(`order_events?select=id&order_id=eq.${d.id}&type=eq.delivered&limit=1`);
    const settle = await get(
      `wallet_transactions?select=id&related_order_id=eq.${d.id}&idempotency_key=in.(vendor-earning:${d.id},runner-fee:${d.id})&limit=1`,
    );
    const pl = await get(
      `platform_ledger?select=id&related_order_id=eq.${d.id}&signed_kobo=gt.0&limit=1`,
    );
    if (!ev.length && !settle.length && !pl.length) {
      never = d;
      break;
    }
  }
  if (!never) throw new Error('no never-settled disputed order');
  const before = await counts(never.id);
  const res = await rpcAs(adminTok, 'admin_resolve_dispute', {
    _order_id: never.id,
    _outcome: 'delivered',
    _resolution: 'QA probe: must be refused',
    _refund_kobo: 0,
  });
  const after = await counts(never.id);
  const [st] = await get(`orders?select=status&id=eq.${never.id}`);
  check(
    !res.ok && res.body?.message === 'dispute_never_settled',
    `admin_resolve_dispute(delivered) on ${never.ref} is refused`,
    `HTTP ${res.status} ${JSON.stringify(res.body).slice(0, 260)}`,
  );
  check(
    st.status === 'disputed' && before.events === after.events && before.wallet === after.wallet,
    'nothing was written',
    `status=${st.status}, events ${before.events}->${after.events}, wallet ${before.wallet}->${after.wallet}`,
  );

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error('\nHALTED:', e.message);
  process.exit(1);
});
