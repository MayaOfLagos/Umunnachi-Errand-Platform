-- F5 — every refund path is idempotent where it must be, and checked.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260915000021_every_refund_path_is_checked.sql \
--     scripts/qa/f5-refund-paths-checked.test.sql
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`,
-- which supplies the `begin` and the `rollback`.
-- ============================================================================

-- Fix-second build P7: this file writes, so it refuses to run anywhere but
-- `scripts/qa/migration-dry-run.mjs`, which sets `qa.dry_run` inside the
-- transaction it rolls back. Run directly, this raises before anything else
-- and the implicit transaction writes nothing.
do $qa_guard$
begin
  if coalesce(current_setting('qa.dry_run', true), '') <> 'on' then
    raise exception 'qa_dry_run_required'
      using detail = 'This test writes. Run it through scripts/qa/migration-dry-run.mjs, which rolls it back.';
  end if;
end
$qa_guard$;

create temp table if not exists f5_results (n int generated always as identity, step text, detail text);

-- The forced failure for assertion 3. A regular function, not pg_temp, because
-- a trigger function has to be resolvable from the trigger's own search_path.
-- Created and dropped inside the rolled-back transaction.
create or replace function public.f5__boom() returns trigger
language plpgsql as $boom$
begin
  if new.related_order_id::text = current_setting('f5.victim', true) then
    raise exception 'f5 forced failure on the victim order' using errcode = 'P0001';
  end if;
  return new;
end $boom$;

do $f5$
declare
  v_admin    uuid;
  v_o        public.orders%rowtype;
  v_o2       public.orders%rowtype;
  v_owner    uuid;
  v_key      text;
  v_n        int;
  v_before   int;
  v_after    int;
  v_declined int;
  v_victim   uuid;
  v_err      text;
  v_row      jsonb;
begin
  select ur.user_id into v_admin from public.user_roles ur where ur.role = 'admin' limit 1;

  -- --------------------------------------------------------------------------
  -- 1. Two declines, same free text, two orders, two refunds — explicit key
  -- --------------------------------------------------------------------------
  -- The fixture is built here because the live database has no `vendor_pending`
  -- order with a vendor on it: all four are custom errands, which carry no
  -- vendor_id (see `docs/fix-first-build/04-FINDINGS.md`). So two paid orders
  -- that belong to a stall and carry neither a refund nor a ledger row are
  -- moved back to `vendor_pending` inside this rolled-back transaction.
  update public.orders set status = 'vendor_pending', placed_at = now() - interval '2 hours'
   where id in (
     select o.id from public.orders o
      where o.vendor_id is not null and o.total_kobo > 0
        and o.status <> 'disputed'
        and exists (select 1 from public.wallet_transactions t
                     where t.related_order_id = o.id and t.type = 'spend' and t.status = 'completed')
        and not exists (select 1 from public.wallet_transactions t
                         where t.related_order_id = o.id and t.type = 'refund')
        and not exists (select 1 from public.platform_ledger pl where pl.related_order_id = o.id)
      order by o.placed_at
      limit 2);

  for v_o in
    select * from public.orders o
     where o.status = 'vendor_pending' and o.vendor_id is not null and o.total_kobo > 0
       and exists (select 1 from public.wallet_transactions t
                    where t.related_order_id = o.id and t.type = 'spend' and t.status = 'completed')
     limit 2
  loop
    select v.owner_id into v_owner from public.vendors v where v.id = v_o.vendor_id;
    perform set_config('request.jwt.claims',
      json_build_object('sub', v_owner::text, 'role', 'authenticated')::text, true);

    v_row := public.vendor_respond_to_order(v_o.id, 'decline', 'out of gas');

    perform set_config('request.jwt.claims', '', true);

    select wt.idempotency_key into v_key from public.wallet_transactions wt
     where wt.related_order_id = v_o.id and wt.type = 'refund' and wt.status = 'completed'
     order by wt.created_at desc limit 1;

    select count(*) into v_n from public.wallet_transactions wt
     where wt.related_order_id = v_o.id and wt.type = 'refund' and wt.status = 'completed';

    select count(*) into v_before from public.platform_ledger pl
     where pl.related_order_id = v_o.id and pl.source = 'refund';

    insert into f5_results(step, detail)
    values ('1 · vendor_respond_to_order(decline, "out of gas") on ' || v_o.ref,
            'refund wallet rows=' || v_n::text ||
            ', key=' || coalesce(v_key, 'NONE') ||
            ', refund ledger rows=' || v_before::text ||
            (case when v_n = 1 and v_key = 'refund:' || v_o.id::text || ':vendor_decline' and v_before = 0
                  then ' — PASS' else ' — FAIL' end));
  end loop;

  -- --------------------------------------------------------------------------
  -- 2. dispute_never_settled — refused on one, accepted on the other
  -- --------------------------------------------------------------------------
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_admin::text, 'role', 'authenticated')::text, true);

  select * into v_o from public.orders o
   where o.status = 'disputed' and not public.order__was_settled(o.id) limit 1;
  if v_o.id is null then
    insert into f5_results(step, detail) values ('2 · no never-settled disputed order', 'SKIPPED');
  else
    begin
      v_row := public.admin_resolve_dispute(v_o.id, 'delivered', 'F5 probe', 0);
      insert into f5_results(step, detail)
      values ('2 · admin_resolve_dispute(delivered) on never-settled ' || v_o.ref,
              'RETURNED A ROW — FAIL');
    exception when others then
      get stacked diagnostics v_err = message_text;
      insert into f5_results(step, detail)
      values ('2 · admin_resolve_dispute(delivered) on never-settled ' || v_o.ref,
              'raised ' || v_err ||
              (case when v_err = 'dispute_never_settled' then ' — PASS' else ' — FAIL' end));
    end;

    -- and the cancelled outcome still works on the same order
    begin
      v_row := public.admin_resolve_dispute(v_o.id, 'cancelled', 'F5 probe — resolve as cancelled', 0);
      insert into f5_results(step, detail)
      values ('2b · admin_resolve_dispute(cancelled) on the same order',
              'status=' || coalesce(v_row ->> 'status', 'null') ||
              (case when (v_row ->> 'status') = 'cancelled_by_admin' then ' — PASS' else ' — FAIL' end));
    exception when others then
      get stacked diagnostics v_err = message_text;
      insert into f5_results(step, detail)
      values ('2b · admin_resolve_dispute(cancelled) on the same order', 'raised ' || v_err || ' — FAIL');
    end;
  end if;

  select * into v_o2 from public.orders o
   where o.status = 'disputed' and public.order__was_settled(o.id) limit 1;
  if v_o2.id is null then
    insert into f5_results(step, detail) values ('3 · no settled disputed order', 'SKIPPED');
  else
    begin
      v_row := public.admin_resolve_dispute(v_o2.id, 'delivered', 'F5 probe — genuinely delivered', 0);
      insert into f5_results(step, detail)
      values ('3 · admin_resolve_dispute(delivered) on settled ' || v_o2.ref,
              'status=' || coalesce(v_row ->> 'status', 'null') ||
              (case when (v_row ->> 'status') = 'delivered' then ' — PASS' else ' — FAIL' end));
    exception when others then
      get stacked diagnostics v_err = message_text;
      insert into f5_results(step, detail)
      values ('3 · admin_resolve_dispute(delivered) on settled ' || v_o2.ref, 'raised ' || v_err || ' — FAIL');
    end;
  end if;

  perform set_config('request.jwt.claims', '', true);
end $f5$;

-- ----------------------------------------------------------------------------
-- 4. One bad order does not stop the auto-decline cron
-- ----------------------------------------------------------------------------
do $f5b$
declare
  v_victim   uuid;
  v_ref      text;
  v_eligible int;
  v_declined int;
  v_note     int;
  v_still    int;
begin
  -- Same fixture problem as assertion 1: three paid orders that belong to a
  -- stall are moved back to `vendor_pending` and aged past the timeout, inside
  -- this rolled-back transaction.
  update public.orders set status = 'vendor_pending', placed_at = now() - interval '2 hours'
   where id in (
     select o.id from public.orders o
      where o.vendor_id is not null and o.total_kobo > 0
        and o.status <> 'disputed' and o.status <> 'vendor_pending'
        and exists (select 1 from public.wallet_transactions t
                     where t.related_order_id = o.id and t.type = 'spend' and t.status = 'completed')
        and not exists (select 1 from public.wallet_transactions t
                         where t.related_order_id = o.id and t.type = 'refund')
        and not exists (select 1 from public.platform_ledger pl where pl.related_order_id = o.id)
      order by o.placed_at
      limit 3);

  select o.id, o.ref into v_victim, v_ref
    from public.orders o
   where o.status = 'vendor_pending' and o.vendor_id is not null
     and o.total_kobo > 0
     and o.placed_at < now() - make_interval(mins => 5)
     and exists (select 1 from public.wallet_transactions t
                  where t.related_order_id = o.id and t.type = 'spend' and t.status = 'completed')
   order by o.placed_at
   limit 1;

  select count(*) into v_eligible from public.orders o
   where o.status = 'vendor_pending' and o.vendor_id is not null
     and o.placed_at < now() - make_interval(mins => 5);

  if v_victim is null or v_eligible < 2 then
    insert into f5_results(step, detail)
    values ('4 · auto-decline isolation', 'SKIPPED — needs a paid stale order and at least one other');
    return;
  end if;

  perform set_config('f5.victim', v_victim::text, true);
  create trigger f5_boom before insert on public.wallet_transactions
    for each row execute function public.f5__boom();

  v_declined := public.orders_auto_decline_stale();

  drop trigger f5_boom on public.wallet_transactions;

  select count(*) into v_note from public.order_events e
   where e.order_id = v_victim and e.type = 'note_added'
     and e.payload ->> 'kind' = 'auto_decline_failed';

  select count(*) into v_still from public.orders o where o.id = v_victim and o.status = 'vendor_pending';

  insert into f5_results(step, detail)
  values ('4 · orders_auto_decline_stale with ' || v_ref || ' forced to fail',
          'eligible=' || v_eligible::text ||
          ', declined=' || v_declined::text ||
          ', victim still vendor_pending=' || v_still::text ||
          ', auto_decline_failed notes=' || v_note::text ||
          (case when v_declined = v_eligible - 1 and v_still = 1 and v_note = 1
                then ' — PASS' else ' — FAIL' end));
end $f5b$;

drop function if exists public.f5__boom();

select step, detail from f5_results order by n;
