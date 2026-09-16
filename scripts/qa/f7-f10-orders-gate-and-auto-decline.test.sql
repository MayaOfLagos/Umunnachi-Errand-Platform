-- F7 + F10 — the `orders` entitlement, and an auto-decline that tells the truth.
-- ============================================================================
--   node scripts/qa/migration-dry-run.mjs \
--     supabase/migrations/20260915000022_orders_entitlement_and_an_honest_auto_decline.sql \
--     scripts/qa/f7-f10-orders-gate-and-auto-decline.test.sql
--
-- Writes money and rolls it all back. Never run outside `migration-dry-run.mjs`.
--
-- NOTE ON ACTORS. `set_config('request.jwt.claims', …)` makes `auth.uid()` the
-- vendor owner, which is what `vendor__resolve` and `vendor__require_feature`
-- read, so the gate is exercised as the owner and not as the superuser. It does
-- NOT exercise PostgREST grants; the REST proof with a real owner JWT is in
-- `docs/fix-first-build/reports/money.md`.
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

create temp table if not exists f710_results (n int generated always as identity, step text, detail text);

do $f7$
declare
  v_v        public.vendors%rowtype;
  v_ok       public.vendors%rowtype;
  v_o        public.orders%rowtype;
  v_row      jsonb;
  v_err      text;
  v_detail   text;
  v_hint     text;
begin
  -- A stall whose KYC is not approved and which is not grandfathered.
  select v.* into v_v from public.vendors v
    left join public.vendor_kyc k on k.vendor_id = v.id
   where coalesce(k.status::text, 'not_started') <> 'approved'
     and coalesce(v.is_verified, false) = false
     and v.owner_id is not null
     and exists (select 1 from public.orders o where o.vendor_id = v.id and o.total_kobo > 0)
   limit 1;

  if v_v.id is null then
    insert into f710_results(step, detail) values ('F7 · no unapproved stall with orders', 'SKIPPED');
  else
    -- Two of that stall's orders, moved back to vendor_pending in this
    -- rolled-back transaction: one to try to accept, one to decline.
    update public.orders set status = 'vendor_pending', placed_at = now() - interval '2 hours'
     where id in (select o.id from public.orders o
                   where o.vendor_id = v_v.id and o.total_kobo > 0
                     and exists (select 1 from public.wallet_transactions t
                                  where t.related_order_id = o.id and t.type = 'spend' and t.status = 'completed')
                   order by o.placed_at desc limit 2);

    perform set_config('request.jwt.claims',
      json_build_object('sub', v_v.owner_id::text, 'role', 'authenticated')::text, true);

    -- accept — must be refused
    select * into v_o from public.orders o where o.vendor_id = v_v.id and o.status = 'vendor_pending' limit 1;
    begin
      v_row := public.vendor_respond_to_order(v_o.id, 'accept');
      insert into f710_results(step, detail)
      values ('F7 · accept on ' || v_v.name || ' (KYC not approved), order ' || v_o.ref, 'ACCEPTED — FAIL');
    exception when others then
      get stacked diagnostics v_err = message_text, v_detail = pg_exception_detail, v_hint = pg_exception_hint;
      insert into f710_results(step, detail)
      values ('F7 · accept on ' || v_v.name || ' (KYC not approved), order ' || v_o.ref,
              'raised ' || v_err || ' detail=' || coalesce(v_detail, '') || ' hint=' || coalesce(v_hint, '') ||
              (case when v_err = 'feature_locked' and v_hint = 'orders' then ' — PASS' else ' — FAIL' end));
    end;

    -- decline — must still work
    select * into v_o from public.orders o where o.vendor_id = v_v.id and o.status = 'vendor_pending'
     order by o.placed_at desc limit 1;
    begin
      v_row := public.vendor_respond_to_order(v_o.id, 'decline', 'closed today');
      insert into f710_results(step, detail)
      values ('F7 · decline on the same stall, order ' || v_o.ref,
              'status=' || coalesce(v_row ->> 'status', 'null') ||
              (case when (v_row ->> 'status') = 'cancelled_by_vendor' then ' — PASS' else ' — FAIL' end));
    exception when others then
      get stacked diagnostics v_err = message_text;
      insert into f710_results(step, detail)
      values ('F7 · decline on the same stall, order ' || v_o.ref, 'raised ' || v_err || ' — FAIL');
    end;

    perform set_config('request.jwt.claims', '', true);
  end if;

  -- A stall that IS approved still accepts.
  select v.* into v_ok from public.vendors v
    join public.vendor_kyc k on k.vendor_id = v.id
   where k.status = 'approved' and v.status = 'open' and v.owner_id is not null
     and exists (select 1 from public.orders o where o.vendor_id = v.id and o.total_kobo > 0)
   limit 1;

  if v_ok.id is null then
    insert into f710_results(step, detail) values ('F7 · no approved open stall', 'SKIPPED');
  else
    update public.orders set status = 'vendor_pending', placed_at = now() - interval '2 hours'
     where id = (select o.id from public.orders o where o.vendor_id = v_ok.id and o.total_kobo > 0
                  order by o.placed_at desc limit 1);
    select * into v_o from public.orders o where o.vendor_id = v_ok.id and o.status = 'vendor_pending' limit 1;

    perform set_config('request.jwt.claims',
      json_build_object('sub', v_ok.owner_id::text, 'role', 'authenticated')::text, true);
    begin
      v_row := public.vendor_respond_to_order(v_o.id, 'accept');
      insert into f710_results(step, detail)
      values ('F7 · accept on ' || v_ok.name || ' (KYC approved), order ' || v_o.ref,
              'status=' || coalesce(v_row ->> 'status', 'null') ||
              (case when (v_row ->> 'status') = 'vendor_accepted' then ' — PASS' else ' — FAIL' end));
    exception when others then
      get stacked diagnostics v_err = message_text, v_hint = pg_exception_hint;
      insert into f710_results(step, detail)
      values ('F7 · accept on ' || v_ok.name || ' (KYC approved), order ' || v_o.ref,
              'raised ' || v_err || ' hint=' || coalesce(v_hint, '') || ' — FAIL');
    end;
    perform set_config('request.jwt.claims', '', true);
  end if;
end $f7$;

-- ----------------------------------------------------------------------------
-- F10 — what the two notifications actually say
-- ----------------------------------------------------------------------------
do $f10$
declare
  v_v        public.vendors%rowtype;
  v_ok       public.vendors%rowtype;
  v_o_bad    uuid;
  v_o_good   uuid;
  v_declined int;
  r          record;
begin
  select v.* into v_v from public.vendors v
    left join public.vendor_kyc k on k.vendor_id = v.id
   where coalesce(k.status::text, 'not_started') <> 'approved'
     and coalesce(v.is_verified, false) = false
     and v.owner_id is not null
     and exists (select 1 from public.orders o where o.vendor_id = v.id and o.total_kobo > 0)
   limit 1;

  select v.* into v_ok from public.vendors v
    join public.vendor_kyc k on k.vendor_id = v.id
   where k.status = 'approved' and v.owner_id is not null
     and exists (select 1 from public.orders o where o.vendor_id = v.id and o.total_kobo > 0)
   limit 1;

  if v_v.id is null or v_ok.id is null then
    insert into f710_results(step, detail) values ('F10 · need one unapproved and one approved stall', 'SKIPPED');
    return;
  end if;

  -- Nothing else may be waiting, or the cron picks it up too and the read below
  -- is ambiguous. Park every other stale vendor_pending order out of the way.
  update public.orders set status = 'created'
   where status = 'vendor_pending' and vendor_id is not null;

  select o.id into v_o_bad from public.orders o
   where o.vendor_id = v_v.id and o.total_kobo > 0
     and exists (select 1 from public.wallet_transactions t
                  where t.related_order_id = o.id and t.type = 'spend' and t.status = 'completed')
   order by o.placed_at desc limit 1;

  select o.id into v_o_good from public.orders o
   where o.vendor_id = v_ok.id and o.total_kobo > 0
     and exists (select 1 from public.wallet_transactions t
                  where t.related_order_id = o.id and t.type = 'spend' and t.status = 'completed')
   order by o.placed_at desc limit 1;

  update public.orders set status = 'vendor_pending', placed_at = now() - interval '2 hours'
   where id in (v_o_bad, v_o_good);

  v_declined := public.orders_auto_decline_stale();
  insert into f710_results(step, detail)
  values ('F10 · orders_auto_decline_stale()', 'declined ' || v_declined::text ||
          (case when v_declined = 2 then ' — PASS' else ' — FAIL' end));

  for r in
    select o.ref,
           case when n.user_id = o.customer_id then 'customer' else 'owner' end as who,
           v.name as stall,
           n.payload ->> 'title' as title,
           n.payload ->> 'body'  as body
      from public.notification_log n
      join public.orders o on o.id = n.related_order_id
      join public.vendors v on v.id = o.vendor_id
     where n.related_order_id in (v_o_bad, v_o_good)
       and n.channel = 'in_app'
       and n.template_key in ('order_declined', 'order_auto_declined')
     order by v.name, who
  loop
    insert into f710_results(step, detail)
    values ('F10 · ' || r.stall || ' / ' || r.ref || ' / ' || r.who, r.title || ' || ' || r.body);
  end loop;

  for r in
    select v.name as stall, a.action
      from public.vendor_audit_log a join public.vendors v on v.id = a.vendor_id
     where a.entity_id in (v_o_bad, v_o_good)
       and a.action like 'order.auto_declined%'
     order by v.name
  loop
    insert into f710_results(step, detail) values ('F10 · audit for ' || r.stall, r.action);
  end loop;
end $f10$;

select step, detail from f710_results order by n;
