-- A zero rider fee is a real value.
-- ============================================================================
-- Fix-second build, P2. Four-sides plan live defect 6 (A-B4 guard rail "Fix
-- `settle__resolve_runner_fee`").
--
-- `settle__resolve_runner_fee` decides what settlement pays the rider. It read
--
--     when coalesce(o.runner_fee_kobo, 0) > 0 then o.runner_fee_kobo
--     else coalesce(o.delivery_fee_kobo, 0)
--
-- so an order priced with a DELIBERATE zero rider fee paid the rider the whole
-- delivery fee instead. Harmless while every quote sets a positive fee; a live
-- mispayment the day a promotion or an admin sets one to zero. "Not set" is
-- NULL, and only NULL falls back to the delivery fee now. (`orders.runner_fee_kobo`
-- is NOT NULL today, so for a stored order the fallback is unreachable and the
-- stored fee, zero included, is always what is paid. The fallback is kept so the
-- seam stays safe if the column is ever relaxed.)
--
-- Measured on the live database, 2026-09-16, before this migration:
--
--     orders                         578   (delivered 370)
--     runner_fee_kobo is null          0
--     runner_fee_kobo = 0              0
--     resolver result would change     0
--
-- So no existing order, settled or not, resolves to a different fee. The block
-- at the bottom re-measures that inside this transaction and raises if it is no
-- longer true, rather than quietly re-pricing a rider's history.
--
-- A SETTLEMENT SEAM, so EXTRACT-AND-ASSERT: the live definition is read with
-- `pg_get_functiondef`, the one condition is asserted to occur exactly once,
-- replaced, and the result asserted. Nothing else in the function moves; its
-- callers (`runner_confirm_delivery`, `runner_trip_earnings`) are not touched.
-- ============================================================================

set local search_path = public, extensions;

do $mig$
declare
  v_src text;
  v_new text;
  a_old constant text := 'when coalesce(o.runner_fee_kobo, 0) > 0 then o.runner_fee_kobo';
  a_new constant text := 'when o.runner_fee_kobo is not null then o.runner_fee_kobo';
begin
  select pg_get_functiondef(p.oid) into v_src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'settle__resolve_runner_fee';

  if v_src is null then
    raise exception 'settle__resolve_runner_fee not found';
  end if;

  if (length(v_src) - length(replace(v_src, a_old, ''))) / length(a_old) <> 1
     or position(a_new in v_src) > 0
  then
    raise exception 'settle__resolve_runner_fee does not have the one anchor this migration expects; it has changed since 20260911000001 and this edit must be redone by hand';
  end if;

  v_new := replace(v_src, a_old, a_new);

  if v_new = v_src
     or (length(v_new) - length(replace(v_new, a_new, ''))) / length(a_new) <> 1
     or position('coalesce(o.runner_fee_kobo, 0) > 0' in v_new) > 0
     or position('else coalesce(o.delivery_fee_kobo, 0)' in v_new) = 0
  then
    raise exception 'settle__resolve_runner_fee edit did not land as asserted';
  end if;

  execute v_new;
end
$mig$;

-- Internal settlement seam: still service_role only.
revoke all on function public.settle__resolve_runner_fee(uuid) from public, anon, authenticated;
grant execute on function public.settle__resolve_runner_fee(uuid) to service_role;

comment on function public.settle__resolve_runner_fee(uuid) is
  'What settlement pays the rider for an order: orders.runner_fee_kobo when it is set, INCLUDING a deliberate zero; the delivery fee only when runner_fee_kobo is NULL. Fix-second build P2 (live defect 6).';

-- ----------------------------------------------------------------------------
-- Assert, inside this transaction: no existing order resolves differently.
-- ----------------------------------------------------------------------------
do $chk$
declare
  v_changed int;
begin
  select count(*) into v_changed
  from public.orders o
  where public.settle__resolve_runner_fee(o.id)
        is distinct from (case when coalesce(o.runner_fee_kobo, 0) > 0 then o.runner_fee_kobo
                               else coalesce(o.delivery_fee_kobo, 0) end);
  if v_changed <> 0 then
    raise exception 'P2 would re-price % existing orders; measured 0 on 2026-09-16. Stop and look before applying.', v_changed;
  end if;
end
$chk$;
