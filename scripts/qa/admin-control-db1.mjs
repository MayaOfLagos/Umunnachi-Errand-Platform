#!/usr/bin/env node
/**
 * Admin-control build, DB-1: every refusal and money path this wave added,
 * proved as the people it is for, through PostgREST and the Edge Functions.
 *
 *   node scripts/qa/admin-control-db1.mjs              # every case
 *   node scripts/qa/admin-control-db1.mjs k7 k1        # any subset (see CASES)
 *   QA_RIDER_INDEX=5 node scripts/qa/admin-control-db1.mjs   # 5 (Chisom Mbah) is the default
 *
 * WHO PLAYS
 *   customer  ac-db1@customer.errand.demo, created on the first run and reused,
 *             funded by the admin through `admin_adjust_wallet`. Its email is on
 *             a `.demo` domain, which Paystack will not take, so its card
 *             payments use the fallback address (K7). It is also the referrer.
 *   invitees  ac-db1-invitee-<run>-<n>@customer.errand.demo, a fresh customer per
 *             referral case (a code can only go in before a first order).
 *   stall     .qa/vendor-credentials.json (Chef Obinna's Grill)
 *   rider     .qa/runner-credentials.json at QA_RIDER_INDEX (default 5)
 *   admin     .qa/credentials.json — every setting change here goes through
 *             `admin_update_setting` as this admin, and is put back in a
 *             `finally` whatever happens.
 *
 * The service role only reads state back, creates QA logins, puts the rider
 * online at the pickup and writes the rider's offer (what `dispatch-order`
 * would do), uploads receipt/delivery photos, and calls
 * `order_settlement_check`. Every case runs its action twice where "twice"
 * means something: a second call is refused or changes nothing.
 *
 * Exit 0 when every check passes, 1 otherwise. Leaves real orders, referrals
 * and pending Paystack attempts behind; settled money cannot be unwound.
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
if (!U || !ANON || !SRV) {
  console.error('.env.local is missing NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY / SERVICE_ROLE_KEY');
  process.exit(1);
}
const svc = { apikey: SRV, authorization: `Bearer ${SRV}`, 'content-type': 'application/json' };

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
const svcRpc = (fn, args) =>
  fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: svc,
    body: JSON.stringify(args),
  }).then((r) => r.json());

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

async function call(token, fn, args) {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: ANON,
      authorization: `Bearer ${token ?? ANON}`,
      'content-type': 'application/json',
    },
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
  if (!r.ok) throw new Error(`${fn} -> ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  return r.body;
}
async function edge(token, fn, body) {
  const r = await fetch(`${U}/functions/v1/${fn}`, {
    method: 'POST',
    headers: {
      apikey: ANON,
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body ?? {}),
  });
  const text = await r.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { ok: r.ok, status: r.status, body: json };
}

const naira = (k) => '₦' + (Number(k) / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 });

let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  —  ' + detail : ''}`);
  if (!ok) failures++;
};
const section = (s) => console.log(`\n== ${s}`);

async function refuses(token, fn, args, code, label) {
  const r = await call(token, fn, args);
  const msg = typeof r.body === 'object' && r.body ? (r.body.message ?? '') : String(r.body);
  const hint = typeof r.body === 'object' && r.body ? (r.body.hint ?? '') : '';
  check(
    !r.ok && msg === code,
    label,
    r.ok ? 'it succeeded' : `HTTP ${r.status} ${msg}${hint ? ' — "' + hint + '"' : ''}`,
  );
  return r;
}

/** Every money row an order has, and a signature that changes if anything is added. */
async function moneyOf(orderId) {
  const [w, l, e, n] = await Promise.all([
    get(
      `wallet_transactions?select=id,wallet_id,type,direction,amount_kobo,idempotency_key,note&related_order_id=eq.${orderId}&order=created_at,id`,
    ),
    get(
      `platform_ledger?select=id,source,signed_kobo,idempotency_key&related_order_id=eq.${orderId}&order=created_at`,
    ),
    get(`order_events?select=id,type&order_id=eq.${orderId}`),
    get(`notification_log?select=id&related_order_id=eq.${orderId}`),
  ]);
  return {
    wallet: w,
    ledger: l,
    events: e.length,
    notes: n.length,
    sig: JSON.stringify([w.map((x) => x.id), l.map((x) => x.id), e.length, n.length]),
  };
}
const byKey = (m, prefix, orderId) =>
  m.wallet
    .filter((x) => x.idempotency_key === `${prefix}:${orderId}`)
    .reduce((s, x) => s + (x.direction === '+' ? 1 : -1) * Number(x.amount_kobo), 0);
const printRows = (m, who) =>
  console.log(
    '   rows:\n' +
      m.wallet
        .map(
          (x) =>
            `     wallet_tx        ${(x.type + x.direction).padEnd(10)} ${String(x.amount_kobo).padStart(9)}  ${who[x.wallet_id] ?? x.wallet_id.slice(0, 8)}  ${x.idempotency_key}`,
        )
        .join('\n') +
      (m.ledger.length ? '\n' : '') +
      m.ledger
        .map(
          (l) =>
            `     platform_ledger  ${l.source.padEnd(10)} ${String(l.signed_kobo).padStart(9)}  Errand    ${l.idempotency_key}`,
        )
        .join('\n'),
  );

const balance = async (uid) =>
  Number((await get(`wallets?select=balance_kobo&user_id=eq.${uid}`))[0]?.balance_kobo ?? 0);

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

// ---------------------------------------------------------------------------

const CASES = ['k7', 'k2', 'k1', 'k4', 'k5', 'k6'];
const want = new Set(process.argv.slice(2));
const run = (k) => want.size === 0 || want.has(k);
for (const k of want)
  if (!CASES.includes(k)) {
    console.error(`unknown case ${k}; cases are ${CASES.join(', ')}`);
    process.exit(1);
  }

(async () => {
  const adminCreds = JSON.parse(readFileSync('.qa/credentials.json', 'utf8'));
  const vend = JSON.parse(readFileSync('.qa/vendor-credentials.json', 'utf8'));
  const runners = JSON.parse(readFileSync('.qa/runner-credentials.json', 'utf8'));
  const riderIndex = Number(process.env.QA_RIDER_INDEX || 5);
  const rider = [runners, ...(runners.others ?? [])][riderIndex];
  if (!Number.isInteger(riderIndex) || !rider)
    throw new Error(`QA_RIDER_INDEX=${process.env.QA_RIDER_INDEX}: no rider login at that index`);

  const adminTok = await signIn(adminCreds.email, adminCreds.password);
  const vendTok = await signIn(vend.email, vend.password);
  const rideTok = await signIn(rider.email, rider.password);
  const runTag = Date.now().toString(36);

  // A QA customer: created once (or per run for invitees), password reset each run.
  const allUsers = async () => {
    const out = [];
    for (let page = 1; page < 20; page++) {
      const list = await fetch(`${U}/auth/v1/admin/users?page=${page}&per_page=500`, {
        headers: svc,
      }).then((r) => r.json());
      const users = list.users ?? [];
      out.push(...users);
      if (users.length < 500) break;
    }
    return out;
  };
  let usersCache = null;
  async function qaCustomer(email, displayName) {
    const PW = 'ac-db1-' + Date.now();
    usersCache ??= await allUsers();
    let user = usersCache.find((u) => u.email === email);
    if (!user) {
      const r = await fetch(`${U}/auth/v1/admin/users`, {
        method: 'POST',
        headers: svc,
        body: JSON.stringify({
          email,
          password: PW,
          email_confirm: true,
          user_metadata: { display_name: displayName, demo: true, admin_control_check: true },
        }),
      });
      if (!r.ok) throw new Error(`create ${email}: ${(await r.text()).slice(0, 200)}`);
      user = await r.json();
      usersCache.push(user);
    } else {
      const r = await fetch(`${U}/auth/v1/admin/users/${user.id}`, {
        method: 'PUT',
        headers: svc,
        body: JSON.stringify({ password: PW, email_confirm: true }),
      });
      if (!r.ok) throw new Error(`reset ${email}: ${(await r.text()).slice(0, 200)}`);
    }
    // Becoming a customer is what mints the referral code (the role trigger).
    if (!(await get(`user_roles?select=role&user_id=eq.${user.id}&role=eq.customer`)).length)
      await post('user_roles', { user_id: user.id, role: 'customer' });
    return { id: user.id, email, name: displayName, tok: await signIn(email, PW) };
  }

  const cust = await qaCustomer('ac-db1@customer.errand.demo', 'Adaeze Controlcheck');

  const [vendor] = await get(`vendors?select=id,name,owner_id,status&owner_id=eq.${vend.owner_id}`);
  if (!vendor || vendor.status !== 'open') throw new Error(`${vend.vendor_name} is not open`);
  const items = await get(
    `menu_items?select=id,name,price_kobo&vendor_id=eq.${vendor.id}&is_available=eq.true&order=price_kobo.desc&limit=2`,
  );

  const who = {
    [cust.id]: 'customer',
    [vendor.owner_id]: 'stall   ',
    [rider.runner_id]: 'rider   ',
  };
  console.log(
    `customer ${cust.email} · stall ${vendor.name} · rider ${rider.runner_name ?? rider.email} (index ${riderIndex}) · admin ${adminCreds.email}`,
  );

  /** A setting, changed as the admin through admin_update_setting. Returns the old value. */
  const settingOf = async (key) =>
    (await get(`admin_settings?select=value&key=eq.${key}`))[0]?.value;
  const setSetting = async (key, value, note) => {
    const r = await rpcAs(adminTok, 'admin_update_setting', {
      _key: key,
      _value: value,
      _note: note ?? 'QA admin-control DB-1 proof (put back at the end of the case)',
    });
    if (r.status !== 'applied' && r.status !== 'unchanged')
      throw new Error(`admin_update_setting ${key}: ${JSON.stringify(r)}`);
    return r;
  };

  const fund = async (c, floor = 6000000, to = 8000000) => {
    const have = await balance(c.id);
    if (have < floor)
      await rpcAs(adminTok, 'admin_adjust_wallet', {
        _user_id: c.id,
        _amount_kobo: to - have,
        _reason: 'QA: admin-control DB-1 float',
      });
  };
  const clearLive = async (c) => {
    const stale = await get(
      `orders?select=id,ref,status&customer_id=eq.${c.id}&status=in.(created,vendor_pending,vendor_accepted,preparing,ready_for_pickup,runner_offered,runner_accepted)`,
    );
    for (const o of stale)
      await call(c.tok, 'customer_cancel_order', { _order_id: o.id, _reason: 'other' });
    return stale.length;
  };

  const place = async (c, tip = 0) => {
    await fund(c);
    return rpcAs(c.tok, 'place_order', {
      _payload: {
        type: 'vendor_order',
        vendor_id: vendor.id,
        items: items.map((i) => ({ menu_item_id: i.id, qty: 1 })),
        dropoff: { line1: 'Behind the school', label: 'Home', lng: 6.9089, lat: 6.1823 },
        payment_method: 'wallet',
        tip_kobo: tip,
        idempotency_key: randomUUID(),
      },
    });
  };
  const placeErrand = async (c, tip = 0) => {
    await fund(c);
    return rpcAs(c.tok, 'place_order', {
      _payload: {
        type: 'custom_errand',
        errand: {
          description:
            'QA admin-control: buy a crate of bottled water at the market and bring it to the gate.',
          budget_kobo: 400000,
        },
        dropoff: { line1: 'Behind the school', label: 'Home', lng: 6.9089, lat: 6.1823 },
        payment_method: 'wallet',
        tip_kobo: tip,
        idempotency_key: randomUUID(),
      },
    });
  };

  const stallTo = async (orderId, to) => {
    const [o] = await get(`orders?select=status&id=eq.${orderId}`);
    if (o.status === 'vendor_pending')
      await rpcAs(vendTok, 'vendor_respond_to_order', { _order_id: orderId, _action: 'accept' });
    if (to === 'preparing' || to === 'ready_for_pickup')
      await rpcAs(vendTok, 'vendor_advance_order', { _order_id: orderId, _to: 'preparing' });
    if (to === 'ready_for_pickup')
      await rpcAs(vendTok, 'vendor_advance_order', { _order_id: orderId, _to: 'ready_for_pickup' });
  };

  /** Rider online where the order is collected, offered it, accepts it through their own RPC. */
  const riderAccepts = async (orderId) => {
    const [o] = await get(`orders?select=pickup_location&id=eq.${orderId}`);
    const now = new Date().toISOString();
    await post('runner_locations', {
      user_id: rider.runner_id,
      location: o.pickup_location ?? 'SRID=4326;POINT(6.9089 6.1823)',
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
      order_id: orderId,
      runner_id: rider.runner_id,
      status: 'pending',
      expires_at: new Date(Date.now() + 120000).toISOString(),
      distance_meters: 500,
      attempt_number: 1,
      radius_km: 3,
    });
    const [offer] = await get(
      `runner_offers?select=id&order_id=eq.${orderId}&runner_id=eq.${rider.runner_id}&status=eq.pending`,
    );
    await rpcAs(rideTok, 'runner_respond_to_offer', { _offer_id: offer.id, _action: 'accept' });
  };
  const upload = async (name) => {
    const path = `${rider.runner_id}/${name}-${Date.now()}.png`;
    await fetch(`${U}/storage/v1/object/runner-media/${path}`, {
      method: 'POST',
      headers: {
        apikey: SRV,
        authorization: `Bearer ${SRV}`,
        'content-type': 'image/png',
        'x-upsert': 'true',
      },
      body: png,
    });
    return path;
  };
  /** The stall hands it over and the rider collects it, each through their own RPC. */
  const toPickedUp = async (orderId) => {
    await stallTo(orderId, 'ready_for_pickup');
    await riderAccepts(orderId);
    const [st] = await get(`orders?select=pickup_code&id=eq.${orderId}`);
    await rpcAs(rideTok, 'runner_confirm_pickup', { _order_id: orderId, _code: st.pickup_code });
  };
  /** The rider delivers it (which settles it, and settles a referral). */
  const confirmDelivery = async (orderId) =>
    rpcAs(rideTok, 'runner_confirm_delivery', {
      _order_id: orderId,
      _photo_path: await upload('ac-db1-delivered'),
    });

  /** A brand-new customer for one referral: a code only goes in before a first order. */
  let inviteeN = 0;
  const newInvitee = async (label) =>
    qaCustomer(
      `ac-db1-invitee-${runTag}-${++inviteeN}@customer.errand.demo`,
      `Invitee ${label} Controlcheck`,
    );
  const [custCode] = await get(`referral_codes?select=code&user_id=eq.${cust.id}`);
  const referralOf = async (inviteeId) =>
    (
      await get(
        `referrals?select=id,status,outcome_reason,referrer_reward_kobo,invitee_reward_kobo,rewarded_at,invitee_first_order_id&invitee_id=eq.${inviteeId}`,
      )
    )[0];
  const creditsOf = async (referralId) =>
    get(
      `wallet_transactions?select=id,wallet_id,amount_kobo,idempotency_key&related_referral_id=eq.${referralId}&type=eq.referral_credit`,
    );
  // What the QA customer has earned as a referrer: every referral credit in its
  // wallet (it never applied a code itself, so all of them are as the referrer),
  // which is exactly what settle__referral measures against the cap.
  const earnedBy = async (uid) =>
    (
      await get(
        `wallet_transactions?select=amount_kobo&wallet_id=eq.${uid}&type=eq.referral_credit&status=eq.completed`,
      )
    ).reduce((s, x) => s + Number(x.amount_kobo), 0);
  const rewardSetting = async (key) => Number(await settingOf(key));

  // ===========================================================================
  if (run('k7')) {
    section(
      'K7 — the Paystack fallback email domain is payments.fallback_email_domain, not a literal',
    );
    const before = await settingOf('payments.fallback_email_domain');
    check(
      before === 'errand.ng',
      'the setting holds today’s value, errand.ng',
      JSON.stringify(before),
    );
    const [plan] = await get(
      'subscription_plans?select=id,code,price_kobo&audience=eq.vendor&is_active=eq.true&price_kobo=gt.0&order=price_kobo&limit=1',
    );
    const topup = () =>
      edge(cust.tok, 'payments-checkout', {
        kind: 'wallet_topup',
        amount_kobo: 100000,
        idempotency_key: `ac-db1-k7-${randomUUID()}`,
      });
    try {
      for (const pass of [1, 2]) {
        const r = await topup();
        check(
          r.ok &&
            /^https:\/\/checkout\.paystack\.com\//.test(r.body?.topup?.authorization_url ?? ''),
          `pass ${pass}: a customer with no usable email (${cust.email}) gets a Paystack checkout on the default domain`,
          `HTTP ${r.status} ${r.body?.topup?.authorization_url ?? JSON.stringify(r.body).slice(0, 160)}`,
        );
      }
      await setSetting('payments.fallback_email_domain', '');
      for (const pass of [1, 2]) {
        const r = await topup();
        check(
          r.status === 503 && r.body?.error === 'fallback_email_domain_not_set',
          `pass ${pass}: the admin empties the setting — payments-checkout refuses and names the setting`,
          `HTTP ${r.status} ${r.body?.error}: "${r.body?.message ?? ''}"`,
        );
        const b = await edge(vendTok, 'billing-checkout', { plan_id: plan.id });
        check(
          b.status === 503 && b.body?.error === 'fallback_email_domain_not_set',
          `pass ${pass}: and so does billing-checkout for ${vend.email} buying ${plan.code}`,
          `HTTP ${b.status} ${b.body?.error}: "${b.body?.message ?? ''}"`,
        );
      }
      await setSetting('payments.fallback_email_domain', 'not a domain');
      const bad = await topup();
      check(
        bad.status === 503 && bad.body?.error === 'fallback_email_domain_not_set',
        'a value that is not a domain is treated as not set',
        `HTTP ${bad.status} ${bad.body?.error}`,
      );
    } finally {
      await setSetting('payments.fallback_email_domain', before ?? 'errand.ng');
    }
    const after = await edge(vendTok, 'billing-checkout', { plan_id: plan.id });
    check(
      after.ok && /^https:\/\/checkout\.paystack\.com\//.test(after.body?.authorization_url ?? ''),
      'put back: billing-checkout starts a Paystack checkout for the stall again',
      `HTTP ${after.status} ${after.body?.authorization_url ?? JSON.stringify(after.body).slice(0, 160)}`,
    );
    check(
      (await settingOf('payments.fallback_email_domain')) === (before ?? 'errand.ng'),
      'and the setting is back to what it was',
      JSON.stringify(await settingOf('payments.fallback_email_domain')),
    );
  }

  // ===========================================================================
  if (run('k2')) {
    section(
      'K2 — referral.enabled: off refuses a new code (programme_off); a referral applied while on is honoured',
    );
    const before = await settingOf('referral.enabled');
    check(
      before === true,
      'the programme is on today (referral.enabled = true)',
      JSON.stringify(before),
    );
    const rewardR = await rewardSetting('referral.reward_referrer_kobo');
    const rewardI = await rewardSetting('referral.reward_invitee_kobo');
    const inv = await newInvitee('K2');
    try {
      await setSetting('referral.enabled', false);
      for (const pass of [1, 2])
        await refuses(
          inv.tok,
          'customer_apply_referral_code',
          { _code: custCode.code },
          'programme_off',
          `pass ${pass}: the admin switched it off — ${inv.email} applying ${custCode.code} is refused`,
        );
      check(
        !(await referralOf(inv.id)),
        'and no referral row was written',
        (await referralOf(inv.id)) ? 'a row exists' : 'none',
      );
      await setSetting('referral.enabled', true);
      const applied = await rpcAs(inv.tok, 'customer_apply_referral_code', {
        _code: custCode.code,
      });
      const pending = await referralOf(inv.id);
      check(
        pending?.status === 'pending' &&
          Number(applied.reward_invitee_kobo) === rewardI &&
          applied.min_order_basis === 'total' &&
          JSON.stringify(applied.qualifying_order_types) ===
            JSON.stringify(['vendor_order', 'custom_errand']),
        'switched back on: the same code goes in, and the terms come back from the settings',
        `${pending?.status}; invitee ${naira(applied.reward_invitee_kobo)}, referrer ${naira(applied.reward_referrer_kobo)}, min ${naira(applied.min_order_kobo)} on ${applied.min_order_basis}, types ${JSON.stringify(applied.qualifying_order_types)}, lapses ${applied.expires_at ?? 'never'}`,
      );

      // The first order, delivered with the programme switched OFF again: the
      // promise made while it was on is kept (F54).
      const o = await place(inv);
      await toPickedUp(o.order_id);
      await setSetting('referral.enabled', false);
      await confirmDelivery(o.order_id);
      await setSetting('referral.enabled', true);
      const done = await referralOf(inv.id);
      const credits = await creditsOf(done.id);
      const toRef = credits.filter((c) => c.wallet_id === cust.id);
      const toInv = credits.filter((c) => c.wallet_id === inv.id);
      const settle = await svcRpc('order_settlement_check', { _order_id: o.order_id });
      check(
        done.status === 'credited' &&
          done.outcome_reason === null &&
          toRef.reduce((s, c) => s + Number(c.amount_kobo), 0) === rewardR &&
          toInv.reduce((s, c) => s + Number(c.amount_kobo), 0) === rewardI &&
          Number(done.referrer_reward_kobo) === rewardR &&
          Number(done.invitee_reward_kobo) === rewardI &&
          done.invitee_first_order_id === o.order_id &&
          settle?.balanced === true,
        `delivered (${o.ref}) while the programme was off: the referral applied while it was on still pays both sides`,
        `referrer ${toRef.map((c) => c.amount_kobo + ' ' + c.idempotency_key).join(',')}; invitee ${toInv.map((c) => c.amount_kobo + ' ' + c.idempotency_key).join(',')}; order drift ${settle?.drift_kobo}`,
      );
      const mine = await rpcAs(inv.tok, 'customer_my_referral', {});
      check(
        Number(mine.reward_paid_kobo) === rewardI && mine.status === 'credited',
        'the invitee reads what actually landed (customer_my_referral.reward_paid_kobo)',
        JSON.stringify(mine),
      );
      const again = await svcRpc('settle__referral', { _order_id: o.order_id });
      check(
        again?.applies === false &&
          again?.why === 'no_pending_referral' &&
          (await creditsOf(done.id)).length === credits.length,
        'settling the same order again pays nothing more',
        `${again?.why}; ${credits.length} credit rows, still`,
      );
    } finally {
      await setSetting('referral.enabled', before ?? true);
    }
    check(
      (await settingOf('referral.enabled')) === (before ?? true),
      'the switch is back to what it was',
      JSON.stringify(await settingOf('referral.enabled')),
    );
  }

  // ===========================================================================
  if (run('k1')) {
    section(
      'K1 — over the referral cap the invited friend is still paid; only the referrer is withheld',
    );
    const capBefore = await settingOf('referral.max_earnings_per_user_kobo');
    const rewardI = await rewardSetting('referral.reward_invitee_kobo');
    const inv = await newInvitee('K1');
    await rpcAs(inv.tok, 'customer_apply_referral_code', { _code: custCode.code });
    const o = await place(inv);
    await toPickedUp(o.order_id);
    const earned = await earnedBy(cust.id);
    const refBal0 = await balance(cust.id);
    const invBal0 = await balance(inv.id);
    try {
      // The QA referrer has earned `earned`; one kobo more is the cap, so this
      // referral's reward would cross it.
      await setSetting('referral.max_earnings_per_user_kobo', earned + 1);
      await confirmDelivery(o.order_id);
    } finally {
      await setSetting('referral.max_earnings_per_user_kobo', capBefore);
    }
    const done = await referralOf(inv.id);
    const credits = await creditsOf(done.id);
    const settle = await svcRpc('order_settlement_check', { _order_id: o.order_id });
    const [row] = await (
      await fetch(`${U}/rest/v1/admin_referrals?select=*&id=eq.${done.id}`, {
        headers: { apikey: ANON, authorization: `Bearer ${adminTok}` },
      })
    ).json();
    const [told] = await get(
      `notification_log?select=payload&user_id=eq.${cust.id}&template_key=eq.referral_credited&channel=eq.in_app&order=created_at.desc&limit=1`,
    );
    const [audit] = await get(
      `audit_log?select=action,after&entity_id=eq.${done.id}&action=eq.referral.over_cap`,
    );
    console.log(
      `   ${o.ref}: referrer had earned ${naira(earned)}, cap set to ${naira(earned + 1)} for the delivery, then put back to ${naira(capBefore)}`,
    );
    check(
      credits.length === 1 &&
        credits[0].wallet_id === inv.id &&
        Number(credits[0].amount_kobo) === rewardI &&
        (await balance(inv.id)) - invBal0 === rewardI &&
        (await balance(cust.id)) - refBal0 === 0,
      `the friend got the ${naira(rewardI)} welcome bonus; the referrer got nothing`,
      credits
        .map(
          (c) =>
            `${c.wallet_id === inv.id ? 'invitee' : 'referrer'} ${c.amount_kobo} ${c.idempotency_key}`,
        )
        .join(', '),
    );
    check(
      done.status === 'credited' &&
        done.outcome_reason === 'over_cap' &&
        Number(done.referrer_reward_kobo) === 0 &&
        Number(done.invitee_reward_kobo) === rewardI,
      'recorded distinctly: credited, outcome_reason over_cap, referrer 0, invitee paid',
      JSON.stringify(done),
    );
    check(
      row?.reward_status === 'over_cap' &&
        Number(row?.reward_kobo) === 0 &&
        Number(row?.invitee_reward_kobo) === rewardI &&
        Number(row?.paid_kobo) === rewardI,
      'the admin reads it in admin_referrals as over_cap (not "voided"), reward_kobo = the referrer’s 0',
      `reward_status ${row?.reward_status}, reward_kobo ${row?.reward_kobo}, invitee ${row?.invitee_reward_kobo}, paid ${row?.paid_kobo}`,
    );
    check(
      Boolean(audit) && Number(audit.after?.invitee_paid_kobo) === rewardI,
      'the audit row referral.over_cap carries both amounts',
      JSON.stringify(audit?.after ?? null),
    );
    check(
      !/Your reward is in your wallet/.test(told?.payload?.body ?? '') &&
        /welcome bonus/.test(told?.payload?.body ?? ''),
      'the referrer is not told a reward landed',
      `"${told?.payload?.body ?? 'nothing'}"`,
    );
    check(
      settle?.balanced === true,
      'the delivery settled and balances',
      `drift ${settle?.drift_kobo}`,
    );
    const again = await svcRpc('settle__referral', { _order_id: o.order_id });
    check(
      again?.why === 'no_pending_referral' && (await creditsOf(done.id)).length === 1,
      'settling it again pays nothing more',
      `${again?.why}`,
    );
    check(
      JSON.stringify(await settingOf('referral.max_earnings_per_user_kobo')) ===
        JSON.stringify(capBefore),
      'the cap is back to what it was',
      JSON.stringify(await settingOf('referral.max_earnings_per_user_kobo')),
    );
  }

  // ===========================================================================
  /** One cancel's money, read from its own rows: refund, stall, rider, Errand, errand spend. */
  const sharesOf = async (orderId, since) => {
    const m = await moneyOf(orderId);
    const refund = m.wallet
      .filter((x) => x.type === 'refund' && x.wallet_id !== vendor.owner_id)
      .filter((x) => !since || !since.wallet.some((y) => y.id === x.id))
      .reduce((s, x) => s + Number(x.amount_kobo), 0);
    return {
      m,
      refund,
      vendor: byKey(m, 'cancel-vendor', orderId),
      runner: byKey(m, 'cancel-runner', orderId),
      spend: byKey(m, 'cancel-errand-spend', orderId),
      platform: m.ledger
        .filter((l) => l.source === 'cancellation_retained')
        .reduce((s, l) => s + Number(l.signed_kobo), 0),
      other: m.ledger.filter((l) => l.source !== 'cancellation_retained'),
    };
  };
  const orderOf = async (orderId) =>
    (
      await get(
        `orders?select=id,ref,type,status,subtotal_kobo,delivery_fee_kobo,service_fee_kobo,tip_kobo,runner_fee_kobo,total_kobo,runner_id&id=eq.${orderId}`,
      )
    )[0];
  const food = (o, g) => Math.round((Number(o.subtotal_kobo) * g) / 100);
  const R = (o) => Math.min(Number(o.runner_fee_kobo), Number(o.delivery_fee_kobo));

  if (run('k4')) {
    section(
      'K4 — every cancellation stage has its own row in cancellation.refund_pct; a missing stage refunds the food in full',
    );
    const policy0 = await settingOf('cancellation.refund_pct');
    check(
      policy0.runner_offered === policy0.ready_for_pickup &&
        policy0.runner_accepted === policy0.ready_for_pickup &&
        policy0.en_route === policy0.picked_up,
      'runner_offered, runner_accepted and en_route have rows, set to what they read before',
      JSON.stringify(policy0),
    );
    /** The admin changes the table for exactly one cancel, then puts it back. */
    const withPolicy = async (policy, fn) => {
      await setSetting('cancellation.refund_pct', policy);
      try {
        return await fn();
      } finally {
        await setSetting('cancellation.refund_pct', policy0);
      }
    };

    for (const pass of [1, 2]) {
      const p = await place(cust, 5000);
      await stallTo(p.order_id, 'ready_for_pickup');
      await riderAccepts(p.order_id);
      const o = await orderOf(p.order_id);
      const [pv, c] = await withPolicy({ ...policy0, runner_accepted: 35 }, async () => [
        await rpcAs(cust.tok, 'customer_cancel_preview', { _order_id: p.order_id }),
        await rpcAs(cust.tok, 'customer_cancel_order', {
          _order_id: p.order_id,
          _reason: 'too_slow',
        }),
      ]);
      const got = await sharesOf(p.order_id);
      const want = {
        refund: food(o, 35) + Number(o.tip_kobo),
        vendor: Number(o.subtotal_kobo) - food(o, 35),
        runner: R(o),
        platform: Number(o.service_fee_kobo) + Number(o.delivery_fee_kobo) - R(o),
      };
      const settle = await svcRpc('order_settlement_check', { _order_id: p.order_id });
      check(
        pv.refund_pct === 35 &&
          c.refund_pct === 35 &&
          got.refund === want.refund &&
          got.vendor === want.vendor &&
          got.runner === want.runner &&
          got.platform === want.platform &&
          Number(pv.refund_kobo) === want.refund &&
          settle?.balanced === true,
        `pass ${pass}: runner_accepted set to 35 (ready_for_pickup still ${policy0.ready_for_pickup}) — ${o.ref} cancelled by the customer at runner_accepted refunds 35% of the food`,
        `refund ${naira(got.refund)} (want ${naira(want.refund)}), stall ${naira(got.vendor)}, rider ${naira(got.runner)}, Errand ${naira(got.platform)}; preview ${pv.refund_pct}%; drift ${settle?.drift_kobo}`,
      );
      printRows(got.m, who);
    }

    const { preparing: _dropped, ...withoutPreparing } = policy0;
    const p = await place(cust, 0);
    await stallTo(p.order_id, 'preparing');
    const [pv, c] = await withPolicy(withoutPreparing, async () => [
      await rpcAs(cust.tok, 'customer_cancel_preview', { _order_id: p.order_id }),
      await rpcAs(cust.tok, 'customer_cancel_order', {
        _order_id: p.order_id,
        _reason: 'changed_mind',
      }),
    ]);
    const got = await sharesOf(p.order_id);
    const settle = await svcRpc('order_settlement_check', { _order_id: p.order_id });
    check(
      c.refund_pct === 100 &&
        pv.refund_pct === 100 &&
        got.refund === Number(c.paid_kobo) &&
        got.vendor === 0 &&
        got.platform === 0 &&
        settle?.balanced === true,
      `the admin removes the preparing row — ${c.ref ?? p.ref} cancelled at preparing gives the food back in full (was: none)`,
      `refund ${naira(got.refund)} of paid ${naira(c.paid_kobo)}, stall ${naira(got.vendor)}; drift ${settle?.drift_kobo}`,
    );
    check(
      JSON.stringify(await settingOf('cancellation.refund_pct')) === JSON.stringify(policy0),
      'the table is back to what it was',
      JSON.stringify(await settingOf('cancellation.refund_pct')),
    );
  }

  // ===========================================================================
  if (run('k5')) {
    section(
      'K5 — the admin may cancel a custom errand the rider has already bought, repaying the rider in the same transaction',
    );
    for (const pass of [1, 2]) {
      const p = await placeErrand(cust, 3000);
      await riderAccepts(p.order_id);
      const spend = 250000;
      await rpcAs(rideTok, 'runner_record_errand_spend', {
        _order_id: p.order_id,
        _spent_kobo: spend,
        _receipt_path: await upload('ac-db1-receipt'),
      });
      const o = await orderOf(p.order_id);

      // The customer's side is unchanged.
      const cpv = await rpcAs(cust.tok, 'customer_cancel_preview', { _order_id: p.order_id });
      check(
        cpv.allowed === false &&
          cpv.refusal === 'errand_already_bought' &&
          /support/i.test(cpv.hint ?? ''),
        `pass ${pass}: the customer's preview still refuses it and points to support`,
        `"${cpv.hint}"`,
      );
      await refuses(
        cust.tok,
        'customer_cancel_order',
        { _order_id: p.order_id, _reason: 'changed_mind' },
        'errand_already_bought',
        `pass ${pass}: and the customer still cannot cancel it`,
      );

      const paid =
        Number(o.subtotal_kobo) +
        Number(o.delivery_fee_kobo) +
        Number(o.service_fee_kobo) +
        Number(o.tip_kobo);
      const want = {
        spend,
        runner: R(o),
        platform: Number(o.service_fee_kobo) + Number(o.delivery_fee_kobo) - R(o),
        vendor: 0,
      };
      want.refund = paid - want.spend - want.runner - want.platform;
      const apv = await rpcAs(adminTok, 'admin_cancel_preview', { _order_id: p.order_id });
      check(
        apv.allowed === true &&
          Number(apv.errand_spend_kobo) === spend &&
          Number(apv.errand_spend_recorded_kobo) === spend &&
          Number(apv.refund_kobo) === want.refund &&
          Number(apv.runner_kobo) === want.runner &&
          Number(apv.platform_kobo) === want.platform,
        `pass ${pass}: the admin's preview allows it and shows the ${naira(spend)} repayment`,
        `rule ${apv.rule}, repay ${naira(apv.errand_spend_kobo)}, refund ${naira(apv.refund_kobo)} (want ${naira(want.refund)}), rider ${naira(apv.runner_kobo)}, Errand ${naira(apv.platform_kobo)}`,
      );

      const b0 = { cust: await balance(cust.id), rider: await balance(rider.runner_id) };
      await rpcAs(adminTok, 'admin_cancel_order', {
        _order_id: p.order_id,
        _reason:
          'QA admin-control K5: the customer changed their mind after the rider bought the goods',
      });
      const got = await sharesOf(p.order_id);
      const settle = await svcRpc('order_settlement_check', { _order_id: p.order_id });
      check(
        got.spend === want.spend &&
          got.runner === want.runner &&
          got.refund === want.refund &&
          got.platform === want.platform &&
          got.vendor === 0 &&
          (await balance(rider.runner_id)) - b0.rider === want.spend + want.runner &&
          (await balance(cust.id)) - b0.cust === want.refund &&
          settle?.balanced === true,
        `pass ${pass}: ${o.ref} cancelled by the admin — the rider gets ${naira(want.spend)} back for the goods and ${naira(want.runner)} for the trip, the customer ${naira(want.refund)}, Errand ${naira(want.platform)}`,
        `repaid ${got.spend}, trip ${got.runner}, refund ${got.refund}, kept ${got.platform}; drift ${settle?.drift_kobo}`,
      );
      printRows(got.m, who);
      const [told] = await get(
        `notification_log?select=payload&related_order_id=eq.${p.order_id}&user_id=eq.${rider.runner_id}&template_key=eq.order_cancelled&channel=eq.in_app`,
      );
      check(
        /you spent on the goods is back in your wallet/.test(told?.payload?.body ?? ''),
        `pass ${pass}: the rider is told the goods money is back`,
        `"${told?.payload?.body ?? 'nothing'}"`,
      );
      const again = await call(adminTok, 'admin_cancel_order', {
        _order_id: p.order_id,
        _reason: 'QA admin-control K5: again',
      });
      const after = await moneyOf(p.order_id);
      check(
        !again.ok && again.body?.message === 'order_not_cancellable' && after.sig === got.m.sig,
        `pass ${pass}: cancelling it again is refused and changes nothing`,
        `HTTP ${again.status} ${again.body?.message}`,
      );
    }
  }

  // ===========================================================================
  if (run('k6')) {
    section('K6 — a dispute resolved as cancelled pays through the split');
    // 1. A rider reports a problem, and the admin resolves it as cancelled.
    for (const pass of [1, 2]) {
      const p = await place(cust, 0);
      await stallTo(p.order_id, 'ready_for_pickup');
      await riderAccepts(p.order_id);
      await rpcAs(rideTok, 'runner_report_problem', {
        _order_id: p.order_id,
        _note: 'QA admin-control K6: the gate is locked and nobody answers',
      });
      const o = await orderOf(p.order_id);
      const g = Number((await settingOf('cancellation.refund_pct')).runner_accepted);
      const want = {
        vendor: Number(o.subtotal_kobo) - food(o, g),
        runner: 0, // the rider reported the problem
        platform: Number(o.service_fee_kobo) + Number(o.delivery_fee_kobo) - R(o),
      };
      want.refund = food(o, g) + R(o) + Number(o.tip_kobo);
      const pv = await rpcAs(adminTok, 'admin_dispute_preview', {
        _order_id: p.order_id,
        _refund_kobo: 0,
      });
      const b0 = { stall: await balance(vendor.owner_id) };
      await rpcAs(adminTok, 'admin_resolve_dispute', {
        _order_id: p.order_id,
        _outcome: 'cancelled',
        _resolution: 'QA admin-control K6: nobody could deliver it',
        _refund_kobo: 0,
      });
      const got = await sharesOf(p.order_id);
      const settle = await svcRpc('order_settlement_check', { _order_id: p.order_id });
      check(
        pv.allowed === true &&
          pv.settled === false &&
          pv.rule === 'rider_accepted' &&
          Number(pv.vendor_kobo) === want.vendor &&
          got.vendor === want.vendor &&
          got.runner === want.runner &&
          got.refund === want.refund &&
          got.platform === want.platform &&
          (await balance(vendor.owner_id)) - b0.stall === want.vendor &&
          settle?.balanced === true,
        `pass ${pass}: ${o.ref}, a rider's problem resolved as cancelled — the stall is paid ${naira(want.vendor)} for the food it prepared (it used to get nothing)`,
        `preview stall ${naira(pv.vendor_kobo)}; paid stall ${naira(got.vendor)}, rider ${naira(got.runner)}, customer ${naira(got.refund)}, Errand ${naira(got.platform)}; drift ${settle?.drift_kobo}`,
      );
      printRows(got.m, who);
      const [told] = await get(
        `notification_log?select=payload&related_order_id=eq.${p.order_id}&user_id=eq.${vendor.owner_id}&template_key=eq.order_cancelled&channel=eq.in_app`,
      );
      check(
        /for the food you prepared/.test(told?.payload?.body ?? ''),
        `pass ${pass}: the stall is told what it received`,
        `"${told?.payload?.body ?? 'nothing'}"`,
      );
      const again = await call(adminTok, 'admin_resolve_dispute', {
        _order_id: p.order_id,
        _outcome: 'cancelled',
        _resolution: 'QA admin-control K6: again',
        _refund_kobo: 0,
      });
      const after = await moneyOf(p.order_id);
      check(
        !again.ok && again.body?.message === 'not_disputed' && after.sig === got.m.sig,
        `pass ${pass}: resolving it again is refused and changes nothing`,
        `HTTP ${again.status} ${again.body?.message}`,
      );
    }

    // 2. The admin's own figure, larger than the split's refund.
    const p = await place(cust, 0);
    await stallTo(p.order_id, 'ready_for_pickup');
    await riderAccepts(p.order_id);
    await rpcAs(adminTok, 'admin_mark_disputed', {
      _order_id: p.order_id,
      _reason: 'QA admin-control K6: the customer says the food never came',
    });
    const o = await orderOf(p.order_id);
    const g = Number((await settingOf('cancellation.refund_pct')).runner_accepted);
    const errand = Number(o.service_fee_kobo) + Number(o.delivery_fee_kobo) - R(o);
    const ask = food(o, g) + errand + 1000; // the split's refund + Errand's whole share + 1,000 of the trip
    const pv = await rpcAs(adminTok, 'admin_dispute_preview', {
      _order_id: p.order_id,
      _refund_kobo: ask,
    });
    await rpcAs(adminTok, 'admin_resolve_dispute', {
      _order_id: p.order_id,
      _outcome: 'cancelled',
      _resolution: 'QA admin-control K6: the customer is owed more than the table says',
      _refund_kobo: ask,
    });
    const got = await sharesOf(p.order_id);
    const settle = await svcRpc('order_settlement_check', { _order_id: p.order_id });
    check(
      pv.refund_source === 'admin' &&
        Number(pv.refund_kobo) === ask &&
        got.refund === ask &&
        got.platform === 0 &&
        got.runner === R(o) - 1000 &&
        got.vendor === Number(o.subtotal_kobo) - food(o, g) &&
        settle?.balanced === true,
      `${o.ref}: the admin asks for ${naira(ask)}, more than the table's ${naira(food(o, g))} — Errand's share goes first, then ${naira(1000)} of the trip; the stall's food is untouched`,
      `preview source ${pv.refund_source}, refund ${naira(pv.refund_kobo)}; paid customer ${naira(got.refund)}, Errand ${naira(got.platform)}, rider ${naira(got.runner)} (was ${naira(R(o))}), stall ${naira(got.vendor)}; drift ${settle?.drift_kobo}`,
    );
    printRows(got.m, who);
  }

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error('\nHALTED:', e.message);
  process.exit(1);
});
