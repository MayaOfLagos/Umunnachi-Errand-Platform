-- settle__components: count the errand money where it actually went.
-- ============================================================================
-- 20260914000001 paid the rider back and returned the change, then zeroed the
-- goods_budget carve-out — and the check immediately failed on all seven,
-- exactly as it should have:
--
--   E14108: total 480000 <> vendor_net 0 + runner_net 80000 + tip 0
--           + platform_take 50000 + debt_recorded 0 + goods_budget 0
--           = 130000 (drift 350000)
--
-- The 3,500.00 had moved into real wallets; the check simply was not told to
-- look for it. v_runner counts only `type = 'earning'`, and a reimbursement is
-- an `adjustment` while the change is a `refund`.
--
-- The tempting fix — type the reimbursement as `earning` so the existing sum
-- picks it up — is wrong. Repaying an outlay is not earning, and it would
-- balance this check by inflating every rider's earnings figure, their wallet
-- summary and the commission base.
--
-- So the money is counted as what it is, read from real wallet rows by their
-- deterministic keys. That is the difference from the carve-out this replaces:
-- goods_budget was satisfied by a number existing in a column; these are only
-- satisfied by money having moved.
-- ============================================================================

set local search_path = public, extensions;

create or replace function public.settle__components(_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_o        public.orders%rowtype;
  v_owner    uuid;
  v_uid      uuid := auth.uid();
  v_jwt_role text;
  v_vendor   bigint := 0;
  v_runner   bigint := 0;
  v_tip      bigint := 0;
  v_platform bigint := 0;
  v_debt     bigint := 0;
  v_goods    bigint := 0;
  v_reimb    bigint := 0;   -- errand goods repaid to the rider
  v_change   bigint := 0;   -- errand change returned to the customer
  v_acct     bigint;
begin
  select * into v_o from public.orders o where o.id = _order_id;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001';
  end if;

  select v.owner_id into v_owner from public.vendors v where v.id = v_o.vendor_id;

  begin
    v_jwt_role := coalesce(auth.jwt() ->> 'role', '');
  exception when others then
    v_jwt_role := '';
  end;

  -- Admins, the service role, the migration/QA context (no JWT at all) and the
  -- three parties to the order. A money breakdown of an order is not secret
  -- from the people whose money it is — the rider is shown his commission
  -- before he accepts (pre-mortem 5.6) and the service fee is on the
  -- customer's receipt — but it is secret from everybody else.
  if not (v_uid is null
          or v_jwt_role = 'service_role'
          or public.has_role(v_uid, 'admin')
          or v_uid = v_o.customer_id
          or v_uid = v_o.runner_id
          or v_uid = v_owner) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_owner is not null then
    select coalesce(sum(case wt.direction when '+' then wt.amount_kobo else -wt.amount_kobo end), 0)
      into v_vendor
    from public.wallet_transactions wt
    where wt.related_order_id = _order_id
      and wt.status = 'completed'
      and wt.type = 'earning'
      and wt.wallet_id = v_owner;
  end if;

  if v_o.runner_id is not null then
    select coalesce(sum(case wt.direction when '+' then wt.amount_kobo else -wt.amount_kobo end), 0)
      into v_runner
    from public.wallet_transactions wt
    where wt.related_order_id = _order_id
      and wt.status = 'completed'
      and wt.type = 'earning'
      and wt.wallet_id = v_o.runner_id;

    select coalesce(sum(case wt.direction when '+' then wt.amount_kobo else -wt.amount_kobo end), 0)
      into v_tip
    from public.wallet_transactions wt
    where wt.related_order_id = _order_id
      and wt.status = 'completed'
      and wt.type = 'tip'
      and wt.wallet_id = v_o.runner_id;
  end if;

  select coalesce(sum(pl.signed_kobo), 0) into v_platform
  from public.platform_ledger pl
  where pl.related_order_id = _order_id;

  v_debt  := public.settle__debt_applied(_order_id);

  -- The shopping budget on a custom errand: the customer's money, spent on the
  -- customer's behalf, never anybody's income. Zero whenever there is a vendor.
  -- goods_budget is now always ZERO, and stays in the payload only so existing
  -- readers do not break. It used to hold an errand's whole budget and declare
  -- it accounted-for merely by existing — no requirement that it reached a
  -- wallet, the ledger or the debt ledger. That was the right call when nothing
  -- could pay it, because six delivered errands could never have passed a
  -- five-component check and naming the money beat hiding it.
  --
  -- As of 20260914000001 an errand's budget is reimbursed to the rider and the
  -- change refunded to the customer, both as real wallet rows, so it is counted
  -- by runner_net and by the refund like any other money. Leaving the old
  -- carve-out would now double-count it AND go on excusing any future hole.
  -- The check is stricter than it was, which is how you know the bug was fixed
  -- rather than moved.
  v_goods := 0;

  -- An errand's budget, counted where it actually went. These are read from
  -- real wallet rows by their deterministic keys, not inferred from the order,
  -- which is the whole difference between this and the goods_budget carve-out
  -- it replaces: that one was satisfied by a number existing, these are only
  -- satisfied by money moving.
  --
  -- Deliberately NOT folded into runner_net. A reimbursement is repayment of an
  -- outlay, not earnings; typing it as `earning` would balance this check and
  -- silently inflate every rider's earnings figure, their wallet summary and
  -- the platform's commission base.
  select coalesce(sum(wt.amount_kobo), 0) into v_reimb
  from public.wallet_transactions wt
  where wt.related_order_id = _order_id
    and wt.status = 'completed'
    and wt.idempotency_key = 'errand-reimbursement:' || _order_id::text;

  select coalesce(sum(wt.amount_kobo), 0) into v_change
  from public.wallet_transactions wt
  where wt.related_order_id = _order_id
    and wt.status = 'completed'
    and wt.idempotency_key = 'errand-change:' || _order_id::text;

  v_acct := v_vendor + v_runner + v_tip + v_platform + v_debt + v_goods + v_reimb + v_change;

  return jsonb_build_object(
    'order_id',            _order_id,
    'ref',                 v_o.ref,
    'status',              v_o.status::text,
    'total_kobo',          coalesce(v_o.total_kobo, 0),
    'subtotal_kobo',       coalesce(v_o.subtotal_kobo, 0),
    'delivery_fee_kobo',   coalesce(v_o.delivery_fee_kobo, 0),
    'runner_fee_kobo',     coalesce(v_o.runner_fee_kobo, 0),
    'service_fee_kobo',    coalesce(v_o.service_fee_kobo, 0),
    'order_tip_kobo',      coalesce(v_o.tip_kobo, 0),
    'vendor_net_kobo',     v_vendor,
    'runner_net_kobo',     v_runner,
    'tip_kobo',            v_tip,
    'platform_take_kobo',  v_platform,
    'debt_recorded_kobo',  v_debt,
    'goods_budget_kobo',   v_goods,
    'errand_reimbursed_kobo', v_reimb,
    'errand_change_kobo',     v_change,
    'accounted_kobo',      v_acct,
    'drift_kobo',          coalesce(v_o.total_kobo, 0) - v_acct,
    'balanced',            coalesce(v_o.total_kobo, 0) = v_acct
  );
end;
$fn$;
