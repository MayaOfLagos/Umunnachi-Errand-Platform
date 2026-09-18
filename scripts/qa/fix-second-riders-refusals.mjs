/**
 * Fix-second build, Riders — P1 proven as the real actor through PostgREST with
 * that rider's own JWT.
 *
 *   node scripts/qa/fix-second-riders-refusals.mjs
 *
 * P1  For every rider currently in debt that `.qa/runner-credentials.json`
 *     holds a login for: read `runner_wallet_summary` as the rider (the numbers
 *     the payouts screen draws), then ask `runner_request_payout` for the whole
 *     wallet and for one kobo over the free balance. Both must raise
 *     `payout_exceeds_free_balance` with the free balance, in kobo, as the
 *     detail -- the same number the view reports as `available_kobo`.
 *
 * Every probe is a refusal, raised before any write, so nothing is left behind.
 * The script re-reads each rider's wallet, debt and payout count through the
 * service role afterwards and fails if any of them moved. It never changes a
 * rider's wallet or debt to make a probe easier; a rider whose free balance is
 * below the payout minimum is reported and skipped for the free+1 probe (the
 * minimum refusal would fire first and prove nothing about debt).
 *
 * The admitted path -- exactly the free balance goes through, and a rider with
 * no debt still withdraws the whole wallet -- is proven in
 * `scripts/qa/p1-payout-debt-cap.test.sql`, rolled back, because a real
 * payout request here would reserve a real rider's money.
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

const get = async (p, headers = svc) => {
  const r = await fetch(`${U}/rest/v1/${p}`, { headers });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(`${p.split('?')[0]}: ${JSON.stringify(j).slice(0, 200)}`);
  return j;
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
/** Returns `{ status, body }` and never throws on a refusal: the refusal IS the result. */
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
  return { status: r.status, body };
}

const naira = (k) => '₦' + (Number(k) / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 });
let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

async function state(runnerId) {
  const [r] = await get(`runners?select=debt_kobo&user_id=eq.${runnerId}`);
  const [w] = await get(`wallets?select=balance_kobo&user_id=eq.${runnerId}`);
  const payouts = await get(`payouts?select=id&user_id=eq.${runnerId}`);
  const txs = await get(`wallet_transactions?select=id&wallet_id=eq.${runnerId}`);
  return {
    debt: Number(r?.debt_kobo ?? 0),
    balance: Number(w?.balance_kobo ?? 0),
    payouts: payouts.length,
    txs: txs.length,
  };
}

(async () => {
  const file = JSON.parse(readFileSync('.qa/runner-credentials.json', 'utf8'));
  const logins = [file, ...(file.others ?? [])];
  const [minSetting] = await get(`admin_settings?select=value&key=eq.payouts.min_amount_kobo`);
  const minKobo = Number(minSetting?.value ?? 100000);

  const owing = await get(`runners?select=user_id,debt_kobo&debt_kobo=gt.0&order=debt_kobo.desc`);
  console.log(`\nP1 — riders in debt: ${owing.length}`);
  if (owing.length === 0) check(false, 'at least one rider in debt to probe');

  for (const o of owing) {
    const login = logins.find((l) => l.runner_id === o.user_id);
    const name = login?.runner_name ?? login?.name ?? o.user_id;
    console.log(`\n   ${name}`);
    if (!login) {
      check(false, 'a QA login exists for this rider', o.user_id);
      continue;
    }
    const before = await state(o.user_id);
    const token = await signIn(login.email, login.password);
    const authed = { apikey: ANON, authorization: `Bearer ${token}` };

    const [summary] = await get(
      `runner_wallet_summary?select=balance_kobo,available_kobo,debt_kobo,can_request_payout,payout_blocked_reason&runner_id=eq.${o.user_id}`,
      authed,
    );
    const free = Math.max(before.balance - before.debt, 0);
    console.log(
      `   wallet ${naira(before.balance)} · owes ${naira(before.debt)} · free ${naira(free)}`,
    );
    check(
      summary &&
        Number(summary.available_kobo) === free &&
        Number(summary.debt_kobo) === before.debt &&
        Number(summary.balance_kobo) === before.balance,
      'runner_wallet_summary, read as the rider, reports the free balance',
      summary
        ? `available ${summary.available_kobo} · debt ${summary.debt_kobo} · can_request ${summary.can_request_payout} · reason ${summary.payout_blocked_reason}`
        : 'no row',
    );

    const [bank] = await get(
      `runner_bank_accounts?select=id&runner_id=eq.${o.user_id}&verified=eq.true&order=is_default.desc&limit=1`,
    );
    if (!bank) {
      check(false, 'the rider has a verified bank account to name', o.user_id);
      continue;
    }

    const whole = await rpcAs(token, 'runner_request_payout', {
      _amount_kobo: before.balance,
      _bank_account_id: bank.id,
      _speed: 'standard',
    });
    check(
      whole.status >= 400 &&
        whole.body?.message === 'payout_exceeds_free_balance' &&
        String(whole.body?.details) === String(free),
      `the whole wallet (${naira(before.balance)}) is refused with the free balance`,
      `${whole.status} ${whole.body?.message} details=${whole.body?.details}`,
    );

    if (free + 1 >= minKobo) {
      const over = await rpcAs(token, 'runner_request_payout', {
        _amount_kobo: free + 1,
        _bank_account_id: bank.id,
        _speed: 'standard',
      });
      check(
        over.status >= 400 &&
          over.body?.message === 'payout_exceeds_free_balance' &&
          String(over.body?.details) === String(free),
        `one kobo over the free balance (${free + 1}) is refused`,
        `${over.status} ${over.body?.message} details=${over.body?.details}`,
      );
    } else {
      console.log(
        `   skip  free+1 probe: ${naira(free + 1)} is below the ${naira(minKobo)} minimum`,
      );
    }

    const after = await state(o.user_id);
    check(
      after.debt === before.debt &&
        after.balance === before.balance &&
        after.payouts === before.payouts &&
        after.txs === before.txs,
      'nothing was written: wallet, debt, payouts and wallet rows unchanged',
      `balance ${before.balance}->${after.balance} · debt ${before.debt}->${after.debt} · payouts ${before.payouts}->${after.payouts} · wallet rows ${before.txs}->${after.txs}`,
    );
  }

  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
