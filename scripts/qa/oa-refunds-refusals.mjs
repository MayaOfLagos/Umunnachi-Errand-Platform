#!/usr/bin/env node
/**
 * Owner-answers build, Refunds — every refusal, over REST, as the real actor.
 *
 *   node scripts/qa/oa-refunds-refusals.mjs
 *
 * A dry run proves arithmetic, not access: `supabase db query` connects as a
 * superuser, where every `has_role(auth.uid(), 'admin')` guard takes its
 * internal branch and every `revoke` is invisible. So everything that is
 * supposed to be refused is proved here instead, signed in as the person it is
 * refused to, over the same HTTP the apps use.
 *
 * What it proves:
 *   R2  a customer cannot call `admin_refund_to_source`; an admin can reach it
 *       (proved by getting past the role gate onto the amount check, so no
 *       money moves)
 *   R4  `customer_request_payout` refuses with `withdrawals_not_offered`, and
 *       the rider payout RPC is not a customer's back door
 *   R5  the internal helpers are not reachable from a browser at all
 *   R6  six top-ups in a row: the sixth is refused with `wallet_rate_limited`,
 *       carrying the window and when it frees up — and it succeeds once that
 *       window has actually passed
 *
 * What it touches on the shared project: it moves `wallet.topup_window_minutes`
 * to 1 for the R6 run and puts it back to 10 in the same run (in a `finally`,
 * so an exception does not leave it moved). It creates wallet top-up payment
 * intents as a real customer — never paid, never settled — and deletes them and
 * their events at the end. It never places an order and never refunds anything.
 *
 * It waits out a one-minute window once, so it takes a little over a minute.
 *
 * Exit codes: 0 every check passed · 1 one or more failed.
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

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail ? ` — ${detail}` : ''}`);
};

async function signIn(email, password) {
  const r = await fetch(`${U}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json();
  if (!j.access_token)
    throw new Error(`sign-in failed for ${email}: ${JSON.stringify(j).slice(0, 200)}`);
  return j.access_token;
}

const H = (token) => ({
  apikey: ANON,
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
});
const SVC = { apikey: SRV, authorization: `Bearer ${SRV}`, 'content-type': 'application/json' };

async function rpc(token, fn, args) {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: token ? H(token) : SVC,
    body: JSON.stringify(args ?? {}),
  });
  const body = await r.json().catch(() => null);
  return { status: r.status, body };
}

async function svcGet(path) {
  const r = await fetch(`${U}/rest/v1/${path}`, { headers: SVC });
  return r.json().catch(() => null);
}

const code = (res) => res.body?.message ?? res.body?.code ?? `http_${res.status}`;

async function setSetting(adminToken, key, value) {
  const res = await rpc(adminToken, 'admin_update_setting', {
    _key: key,
    _value: value,
    _note: 'oa-refunds-refusals.mjs, put back in the same run',
  });
  if (res.status !== 200) throw new Error(`could not set ${key}: ${JSON.stringify(res.body)}`);
  return res.body;
}

async function main() {
  const admin = JSON.parse(readFileSync('.qa/credentials.json', 'utf8'));
  const customers = JSON.parse(readFileSync('.qa/customer-credentials.json', 'utf8')).customers;

  const adminToken = await signIn(admin.email, admin.password);

  // A customer with no wallet top-up in the last ten minutes, so the count the
  // limit reads starts at zero and this run measures itself, not history.
  let who = null;
  let token = null;
  for (const c of Object.values(customers)) {
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const rows = await svcGet(
      `payment_intents?select=id&user_id=eq.${c.id}&purpose=eq.wallet_fund&created_at=gte.${since}`,
    );
    if (!Array.isArray(rows) || rows.length !== 0) continue;
    // Not every seeded QA customer still has working credentials; the first one
    // that signs in and has been quiet for ten minutes is the one we use.
    try {
      token = await signIn(c.email, c.password);
    } catch {
      continue;
    }
    who = c;
    break;
  }
  if (!who)
    throw new Error(
      'no QA customer that both signs in and has been quiet for ten minutes was found',
    );
  console.log(`\nsigned in: admin ${admin.email}, customer ${who.name} (${who.email})\n`);

  // An order to aim the R2 refusals at. Never refunded by this script: the
  // admin's call is made with an amount of 0, which passes the role gate and
  // stops on the amount check.
  const [order] = await svcGet('orders?select=id,ref&status=eq.delivered&limit=1');

  // ------------------------------------------------------------------ R2 ---
  let res = await rpc(token, 'admin_refund_to_source', {
    _order_id: order.id,
    _amount_kobo: 50000,
    _reason: 'a customer should never get this far',
  });
  check(
    'R2 · a customer calling admin_refund_to_source is refused',
    res.status === 403 || code(res) === 'forbidden',
    `${res.status} ${code(res)}`,
  );

  res = await rpc(adminToken, 'admin_refund_to_source', {
    _order_id: order.id,
    _amount_kobo: 0,
    _reason: 'role gate probe — no money moves at 0',
  });
  check(
    'R2 · an admin reaches it (past the role gate, stopped by the amount)',
    code(res) === 'refund_amount_invalid',
    `${res.status} ${code(res)}`,
  );

  // The service key is what every automated job, webhook and cron runs as. It
  // is refused too, which is the strongest reading of "nothing in the system
  // does this by itself": a card reversal needs a named admin behind it.
  res = await rpc(null, 'admin_refund_to_source', {
    _order_id: order.id,
    _amount_kobo: 50000,
    _reason: 'the service key should never get this far either',
  });
  check(
    'R2 · not even the service key can push money to a card',
    res.status === 403 || code(res) === 'forbidden',
    `${res.status} ${code(res)}`,
  );

  // ------------------------------------------------------------------ R4 ---
  res = await rpc(token, 'customer_request_payout', { _amount_kobo: 100000 });
  check(
    'R4 · a customer withdrawal is refused with withdrawals_not_offered',
    code(res) === 'withdrawals_not_offered',
    `${res.status} ${code(res)} · ${res.body?.hint ?? ''}`,
  );

  res = await rpc(token, 'runner_request_payout', {
    _amount_kobo: 100000,
    _bank_account_id: '00000000-0000-0000-0000-000000000000',
    _speed: 'next_day',
  });
  check(
    "R4 · the rider payout RPC is not a customer's back door",
    res.status >= 400 && code(res) !== 'ok',
    `${res.status} ${code(res)}`,
  );

  // ------------------------------------------------------------------ R5 ---
  for (const fn of [
    'wallet__rate_check',
    'refunds__deduction_kobo',
    'order__refund_deducted_kobo',
    'wallet__customer_withdrawals_enabled',
  ]) {
    res = await rpc(
      token,
      fn,
      fn === 'wallet__rate_check' ? { _user: who.id, _kind: 'topup' } : {},
    );
    check(
      `R5 · ${fn} is not reachable from a browser`,
      res.status === 404 || res.status === 403 || String(code(res)).includes('permission denied'),
      `${res.status} ${code(res)}`,
    );
  }

  res = await rpc(token, 'admin_update_setting', {
    _key: 'refunds.deduction_kobo',
    _value: 500,
    _note: 'a customer should never get this far',
  });
  check(
    'R1 · a customer cannot move refunds.deduction_kobo',
    res.status === 403 || code(res) === 'forbidden',
    `${res.status} ${code(res)}`,
  );

  // ------------------------------------------------------------------ R6 ---
  // The shipped window is ten minutes. Move it to one so the "and then it frees
  // up" half can be proved by waiting rather than by faking a clock.
  const madeIntents = [];
  try {
    await setSetting(adminToken, 'wallet.topup_window_minutes', 1);
    const limits = await rpc(null, 'wallet__rate_limits', { _kind: 'topup' });
    check(
      'R6 · the limit reads 5 per 1 minute for this run',
      limits.body?.max_per_window === 5 && limits.body?.window_minutes === 1,
      JSON.stringify(limits.body),
    );

    const attempt = async (n) =>
      rpc(token, 'customer_start_topup', {
        _amount_kobo: 50000,
        _idem: `oa-r6-${Date.now()}-${n}`,
      });

    let refused = null;
    for (let n = 1; n <= 5; n += 1) {
      const r = await attempt(n);
      if (r.status === 200 && r.body?.intent_id) madeIntents.push(r.body.intent_id);
      check(
        `R6 · top-up ${n} of 5 inside the window is allowed`,
        r.status === 200 && !!r.body?.intent_id,
        `${r.status} ${r.body?.state ?? code(r)}`,
      );
    }

    const sixth = await attempt(6);
    if (sixth.status === 200 && sixth.body?.intent_id) madeIntents.push(sixth.body.intent_id);
    refused = sixth;
    let detail = null;
    try {
      detail = JSON.parse(sixth.body?.details ?? sixth.body?.detail ?? 'null');
    } catch {
      detail = null;
    }
    check(
      'R6 · the sixth is refused with wallet_rate_limited',
      code(sixth) === 'wallet_rate_limited',
      `${sixth.status} ${code(sixth)}`,
    );
    check(
      'R6 · the refusal carries the window and when it frees up',
      detail?.limit === 'count' &&
        detail?.window_minutes === 1 &&
        detail?.max_per_window === 5 &&
        detail?.used_count === 5 &&
        typeof detail?.retry_after_seconds === 'number' &&
        detail.retry_after_seconds > 0 &&
        detail.retry_after_seconds <= 60 &&
        typeof detail?.retry_at === 'string',
      JSON.stringify(detail),
    );
    check(
      'R6 · and says it in words, not a code',
      typeof refused.body?.hint === 'string' && /minute/.test(refused.body.hint),
      refused.body?.hint ?? '(no hint)',
    );

    const waitMs = (detail?.retry_after_seconds ?? 61) * 1000 + 3000;
    console.log(`\n  … waiting ${Math.round(waitMs / 1000)}s for the window to pass\n`);
    await new Promise((r) => setTimeout(r, waitMs));

    const after = await attempt(7);
    if (after.status === 200 && after.body?.intent_id) madeIntents.push(after.body.intent_id);
    check(
      'R6 · once the window has passed, the next top-up is allowed',
      after.status === 200 && !!after.body?.intent_id,
      `${after.status} ${after.body?.state ?? code(after)}`,
    );
  } finally {
    await setSetting(adminToken, 'wallet.topup_window_minutes', 10);
    const back = await rpc(null, 'wallet__rate_limits', { _kind: 'topup' });
    check(
      'R6 · the window is back to the shipped 10 minutes',
      back.body?.window_minutes === 10 && back.body?.max_per_window === 5,
      JSON.stringify(back.body),
    );

    // Leave no litter: these intents were never paid and never will be.
    if (madeIntents.length) {
      const list = `(${madeIntents.join(',')})`;
      await fetch(`${U}/rest/v1/payment_events?intent_id=in.${list}`, {
        method: 'DELETE',
        headers: SVC,
      });
      const del = await fetch(`${U}/rest/v1/payment_intents?id=in.${list}`, {
        method: 'DELETE',
        headers: { ...SVC, prefer: 'return=representation' },
      });
      const gone = await del.json().catch(() => []);
      check(
        'R6 · the test top-up intents are deleted',
        Array.isArray(gone) && gone.length === madeIntents.length,
        `${Array.isArray(gone) ? gone.length : 0} of ${madeIntents.length}`,
      );
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
