-- A refund after a split cancel is Errand's money, and is recorded as such.
-- ============================================================================
-- Cancel-split build, found proving D2. After 20260917000011 a cancel can leave
-- an order with every kobo of the customer's payment accounted for and nothing
-- kept by Errand: at `preparing`, say, the customer gets D + F + S x 50% back
-- and the stall is paid the other half of the food, so
--
--   paid through Errand = refunded + paid to the stall        (kept = 0)
--
-- An admin's goodwill refund on that order afterwards (admin_issue_refund, up
-- to paid - refunded, as R3 allows) is not the customer's own money coming
-- back: that money is already refunded or the stall's. It is Errand's. The
-- refund seam's F4 rule writes the matching negative `refund` ledger row only
-- when the order carries a positive ledger row (a take, or R2's kept row) or
-- was delivered -- neither is true here -- so it wrote the customer's credit
-- with no expense row, and `order_settlement_check` refused the refund with
-- `settlement_imbalance` (drift = the goodwill). Loud and rolled back, so no
-- money was ever wrong; but a goodwill refund on such an order could not be
-- given at all. Measured by `r2-cancelled-order-keeps-its-books.test.sql` step 3
-- against the split, before this migration.
--
-- THE FIX, one condition in `admin__refund_to_wallet`: the refund is also
-- Errand's money when the order already carries a cancel share
-- (`cancel-vendor:<order_id>` or `cancel-runner:<order_id>`). The cancel's own
-- refund is written BEFORE its shares (customer_cancel_order and
-- admin_cancel_order call the seam, then order__cancel_pay_shares), so the
-- customer's own refund on the cancel still writes no ledger row, as F4 wants.
-- A goodwill refund after a split cancel where Errand did keep something already
-- wrote its row (the kept row is a positive take); nothing changes there.
--
-- Extracted and edited, never retyped: the anchor must occur exactly once.
-- ============================================================================

set local search_path = public, extensions;

do $edit$
declare
  v_src text;
  v_new text;
  v_old text := $o$  v_earned := (v_take > 0) or (v_order.status = 'delivered');$o$;
  v_rep text := $n$  v_earned := (v_take > 0) or (v_order.status = 'delivered')
    -- Cancel-split build (20260917000012). After a cancel paid the stall or the
    -- rider their share, every kobo the customer paid is refunded, kept or
    -- theirs, so a further refund is Errand's own money even when Errand kept
    -- nothing, and gets its expense row. The cancel's own refund runs before its
    -- shares are written, so it is still the customer's money and writes none.
    or exists (select 1 from public.wallet_transactions ct
                where ct.related_order_id = _order_id
                  and ct.status = 'completed'
                  and ct.idempotency_key in ('cancel-vendor:' || _order_id::text,
                                             'cancel-runner:' || _order_id::text));$n$;
begin
  select replace(pg_get_functiondef(p.oid), chr(13), '') into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'admin__refund_to_wallet';
  if v_src is null then
    raise exception 'admin__refund_to_wallet not found';
  end if;
  if (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'admin__refund_to_wallet: the F4 line is not where this migration expects it';
  end if;
  v_new := replace(v_src, v_old, v_rep);
  execute v_new;
end $edit$;

-- The seam stays internal (create or replace keeps the grants; this says so).
revoke all on function public.admin__refund_to_wallet(uuid, bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.admin__refund_to_wallet(uuid, bigint, text, jsonb) to service_role;

do $sanity$
declare
  r      record;
  v_seen int := 0;
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'admin__refund_to_wallet'
                    and p.prosrc like '%cancel-vendor:%' and p.prosrc like '%order__paid_kobo%') then
    raise exception 'the goodwill rule did not land in admin__refund_to_wallet';
  end if;

  for r in
    select o.id from public.orders o
     where o.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor', 'cancelled_by_admin', 'failed_no_runner')
  loop
    perform public.order_settlement_check(r.id);   -- raises unless it balances
    v_seen := v_seen + 1;
  end loop;
  raise notice 'goodwill after a split cancel: % delivered, cancelled or failed order(s) balance', v_seen;
end $sanity$;
