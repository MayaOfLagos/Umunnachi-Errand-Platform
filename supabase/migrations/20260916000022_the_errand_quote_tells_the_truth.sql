-- The errand quote tells the truth about the budget.
-- ============================================================================
-- Fix-second build, P3. Four-sides plan live defect 8 (R-B1 guard rail "Fix the
-- stale `budget_charged: false`").
--
-- Since `20260914000001_errand_reimbursement.sql` the customer's shopping budget
-- IS charged: it is `subtotal_kobo`, it is inside `total_kobo`, the rider is
-- repaid what they spent at delivery and the change goes back to the customer's
-- wallet (`settle__errand_goods`). Two functions still said otherwise:
--
--   quote_errand_pricing     breakdown.budget_charged = false, and a
--                            budget_note saying the budget "is not charged
--                            through the platform and is not part of total_kobo"
--   customer_errand_options  budget_charged = false
--
-- Nothing in any app reads either key today (grepped 2026-09-16: the only
-- readers are `scripts/qa/custom-errand.test.sql`, updated in the same commit).
-- They are fixed anyway, because the next screen built on them would lie to a
-- customer about money -- the plan's own words.
--
-- `budget_charged` becomes `true` rather than disappearing, so a reader that
-- checks the key gets the right answer instead of a missing one.
--
-- Both edits are EXTRACT-AND-ASSERT: the live definition is read with
-- `pg_get_functiondef`, each anchor is asserted to occur exactly once, replaced,
-- and the result asserted. `quote_errand_pricing` is priced money; nothing else
-- in it moves.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. quote_errand_pricing
-- ----------------------------------------------------------------------------
do $mig$
declare
  v_src text;
  v_new text;
  a_flag constant text := '''budget_charged'',        false,';
  n_flag constant text := '''budget_charged'',        true,';
  a_note constant text := '''budget_note'',           ''The shopping budget is a spending cap the rider must not exceed. It is not charged through the platform and is not part of total_kobo.'',';
  n_note constant text := '''budget_note'',           ''The shopping budget is charged up front with the fees: it is subtotal_kobo and it is inside total_kobo. It is also a cap the rider must not spend past. At delivery the rider is repaid what they actually spent, and whatever is not spent goes back to the customer''''s Errand wallet (settle__errand_goods).'',';
begin
  select pg_get_functiondef(p.oid) into v_src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'quote_errand_pricing';

  if v_src is null then
    raise exception 'quote_errand_pricing not found';
  end if;

  if (length(v_src) - length(replace(v_src, a_flag, ''))) / length(a_flag) <> 1
     or (length(v_src) - length(replace(v_src, a_note, ''))) / length(a_note) <> 1
  then
    raise exception 'quote_errand_pricing does not have the two anchors this migration expects; it has changed since 20260914000001 and this edit must be redone by hand';
  end if;

  v_new := replace(replace(v_src, a_flag, n_flag), a_note, n_note);

  if v_new = v_src
     or position(a_flag in v_new) > 0
     or position('It is not charged through the platform' in v_new) > 0
     or (length(v_new) - length(replace(v_new, n_flag, ''))) / length(n_flag) <> 1
     or position('''total_kobo'',        v_budget + v_fee + v_service' in v_new) = 0
  then
    raise exception 'quote_errand_pricing edit did not land as asserted';
  end if;

  execute v_new;
end
$mig$;

-- ----------------------------------------------------------------------------
-- 2. customer_errand_options
-- ----------------------------------------------------------------------------
do $mig$
declare
  v_src text;
  v_new text;
  a_flag constant text := '''budget_charged'',     false,';
  n_flag constant text := '''budget_charged'',     true,';
begin
  select pg_get_functiondef(p.oid) into v_src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'customer_errand_options';

  if v_src is null then
    raise exception 'customer_errand_options not found';
  end if;

  if (length(v_src) - length(replace(v_src, a_flag, ''))) / length(a_flag) <> 1 then
    raise exception 'customer_errand_options does not have the anchor this migration expects; it has changed since 20260912000006 and this edit must be redone by hand';
  end if;

  v_new := replace(v_src, a_flag, n_flag);

  if v_new = v_src or position(a_flag in v_new) > 0 or position(n_flag in v_new) = 0 then
    raise exception 'customer_errand_options edit did not land as asserted';
  end if;

  execute v_new;
end
$mig$;

-- `create or replace` keeps grants; restated.
revoke all on function public.quote_errand_pricing(geography, bigint, uuid, timestamptz) from public, anon;
grant execute on function public.quote_errand_pricing(geography, bigint, uuid, timestamptz) to authenticated, service_role;
revoke all on function public.customer_errand_options() from public, anon;
grant execute on function public.customer_errand_options() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Assert, inside this transaction: the quote says what it charges.
-- ----------------------------------------------------------------------------
do $chk$
declare
  v_point geography;
  v_q     jsonb;
begin
  select m.location into v_point from public.markets m limit 1;
  if v_point is null then
    return;  -- no market to price from; the anchors above are the proof
  end if;

  v_q := public.quote_errand_pricing(v_point, 450000, null, now());

  if (v_q #>> '{breakdown,budget_charged}')::boolean is distinct from true
     or (v_q ->> 'subtotal_kobo')::bigint <> 450000
     or (v_q ->> 'total_kobo')::bigint <> 450000 + (v_q ->> 'delivery_fee_kobo')::bigint + (v_q ->> 'service_fee_kobo')::bigint
  then
    raise exception 'quote_errand_pricing does not say what it charges: %', v_q;
  end if;
end
$chk$;
