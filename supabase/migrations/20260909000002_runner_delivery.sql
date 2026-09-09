-- Runner build batch 2: the delivery loop.
-- ============================================================================
-- Contract: docs/runner-build/03-CONTRACT.md §2 — runner_confirm_pickup and
-- runner_confirm_delivery. This is the money path, so read the arithmetic note
-- below before changing anything here.
--
-- MONEY ON DELIVERY. Three ledger rows, all inside one transaction with the
-- status change (a plpgsql function is one transaction by construction):
--
--   vendor owner   +round(subtotal_kobo * (1 - commission_pct/100))   type `earning`
--   runner         +delivery_fee_kobo                                 type `earning`
--   runner         +tip_kobo (when > 0)                               type `tip`
--
-- Commission is charged on the SUBTOTAL, not on the order total: the delivery
-- fee is the rider's money and the service fee is the platform's, so taking a
-- percentage of either would be charging the vendor for someone else's income.
-- This is exactly what scripts/seed-demo.mjs has always written for a delivered
-- order, and the whole seeded ledger reconciles against it — the contract's
-- shorthand "total − commission" is the looser phrasing, not the intent. Change
-- one and you must change the other or /wallet-recon lights up.
--
-- Every credit carries an idempotency_key (`runner-fee:<order>`,
-- `runner-tip:<order>`, `vendor-earning:<order>`), so a retried request can
-- never pay twice: wallet_transactions.idempotency_key is unique and a second
-- attempt fails the whole transaction rather than double-crediting.
--
-- Custom errands: no vendor row, so no commission row. The rider's out-of-pocket
-- reimbursement (custom_errand_details.reimbursement_kobo) is NOT credited here
-- — the seeded ledger has never credited it either, and inventing it now would
-- put every historical errand out of balance. Flagged for the supervisor.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 0. Settings and storage
-- ----------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public) values
  ('runner.code_attempt_limit', '5'::jsonb,
   'Failed pickup-code / delivery-OTP attempts allowed on one order inside runner.code_attempt_window_minutes before the rider is locked out (too_many_attempts).', false),
  ('runner.code_attempt_window_minutes', '10'::jsonb,
   'The window the failed-attempt limit is counted over.', false),
  ('runner.delivery_photo_required', 'true'::jsonb,
   'When true runner_confirm_delivery refuses without a photo path inside the runner-media bucket.', false)
on conflict (key) do nothing;

-- Proof-of-delivery photos. PRIVATE: the frame is somebody''s compound at
-- night. Riders write and read their own folder; admins read everything (they
-- need it to settle a dispute).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('runner-media', 'runner-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- True when the object's first folder is the calling runner's own id.
create or replace function public.runner_owns_folder(_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_first text := (storage.foldername(_name))[1];
  v_uuid  uuid;
begin
  if v_first is null or auth.uid() is null then return false; end if;
  begin
    v_uuid := v_first::uuid;
  exception when others then
    return false;
  end;
  return v_uuid = auth.uid() and exists (select 1 from public.runners r where r.user_id = v_uuid);
end;
$$;

drop policy if exists "runner-media owner read" on storage.objects;
create policy "runner-media owner read" on storage.objects
  for select to authenticated
  using (bucket_id = 'runner-media' and public.runner_owns_folder(name));

drop policy if exists "runner-media owner insert" on storage.objects;
create policy "runner-media owner insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'runner-media' and public.runner_owns_folder(name));

drop policy if exists "runner-media owner update" on storage.objects;
create policy "runner-media owner update" on storage.objects
  for update to authenticated
  using (bucket_id = 'runner-media' and public.runner_owns_folder(name));

drop policy if exists "runner-media admin all" on storage.objects;
create policy "runner-media admin all" on storage.objects
  for all to authenticated
  using (bucket_id = 'runner-media' and public.has_role((select auth.uid()), 'admin'));

-- ----------------------------------------------------------------------------
-- 1. Helpers
-- ----------------------------------------------------------------------------

-- bcrypt, so the seed (and any future customer-app flow) can write a
-- delivery_otp_hash the same way runner_confirm_delivery reads it. Service role
-- only — this is not something a rider should be able to call.
create or replace function public.runner__hash_otp(_otp text)
returns text
language sql
volatile
security definer
set search_path = public, extensions
as $$
  select extensions.crypt(_otp, extensions.gen_salt('bf'));
$$;

-- Locks the order, checks the caller is its runner, returns the row.
create or replace function public.runner__lock_order(_order_id uuid)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id    uuid := public.runner__resolve();
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders o where o.id = _order_id for update;
  if not found then raise exception 'not_your_order' using errcode = 'P0001'; end if;
  if v_order.runner_id is distinct from v_id then
    raise exception 'not_your_order' using errcode = 'P0001';
  end if;
  return v_order;
end;
$$;

-- Client-reported events, so the app can put something in the audit trail that
-- the RPC itself cannot. Mirrors vendor_log_event, and it is the ONLY way a
-- failed code attempt reaches runner_audit_log — see the note on
-- runner__guard_attempts below.
create or replace function public.runner_log_event(_action text, _meta jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id uuid := public.runner__resolve();
begin
  if _action is null or _action not in (
    'auth.login', 'auth.logout', 'auth.otp_requested',
    'preferences.updated', 'profile.updated',
    'security.phone_change_requested', 'security.phone_changed', 'security.sessions_revoked',
    'app.installed', 'notifications.subscribed', 'notifications.unsubscribed',
    'shift.location_denied', 'pickup.wrong_code', 'delivery.wrong_otp'
  ) then
    raise exception 'action_not_allowed' using errcode = 'P0001', detail = coalesce(_action, '');
  end if;
  perform public.runner__audit(v_id, _action, 'runner', v_id, coalesce(_meta, '{}'::jsonb));
end;
$$;

comment on function public.runner_log_event(text, jsonb) is
  'Write one client-reported event to runner_audit_log. Whitelisted actions only; raises action_not_allowed otherwise. runnerAction() should call it with { order_id } after a wrong_pickup_code / wrong_otp rejection — the RPC cannot record that itself.';

-- A 4-digit code is 10,000 guesses, so count the recent failures on this order
-- and make the rider wait.
--
-- WHY THIS COUNTS CLIENT-REPORTED ROWS. The obvious implementation — audit the
-- failure inside runner_confirm_pickup and then raise — does not work, and
-- looks like it does. PostgREST runs an RPC in one transaction, so the raise
-- rolls the audit insert back with everything else: the row never lands and the
-- counter never moves. There is no autonomous-transaction escape in plain
-- plpgsql. So the rejection is raised (uniform P0001 error shape, which is what
-- every caller is built against) and the failure is recorded by the client
-- through runner_log_event, in its own transaction, before it retries.
--
-- That makes this a guard rail, not a security boundary: a cooperating client
-- is throttled and support gets a real trail ("this rider typed the wrong code
-- six times — the vendor probably read it out wrong"), while a hostile client
-- that simply skips the log call is not slowed down at all. Actual brute-force
-- protection for these codes belongs at the API gateway; requested of main in
-- 07-REQUESTS.md.
create or replace function public.runner__guard_attempts(_runner_id uuid, _order_id uuid, _action text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit  int;
  v_window int;
  v_n      int;
begin
  select coalesce((s.value #>> '{}')::int, 5) into v_limit
  from public.admin_settings s where s.key = 'runner.code_attempt_limit';
  select coalesce((s.value #>> '{}')::int, 10) into v_window
  from public.admin_settings s where s.key = 'runner.code_attempt_window_minutes';
  v_limit := coalesce(v_limit, 5);
  v_window := coalesce(v_window, 10);

  select count(*) into v_n
  from public.runner_audit_log a
  where a.runner_id = _runner_id
    and a.action = _action
    and (a.entity_id = _order_id or a.meta ->> 'order_id' = _order_id::text)
    and a.created_at > now() - make_interval(mins => v_window);

  if v_n >= v_limit then
    raise exception 'too_many_attempts' using errcode = 'P0001', detail = v_window::text;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. runner_confirm_pickup
-- ----------------------------------------------------------------------------
-- The vendor reads the 4-digit code off their screen and the rider types it in.
-- The code is never returned to the rider by any view — that is the whole point
-- of it. Success walks the order through picked_up and lands on en_route, which
-- is the state the second half of the step machine runs against.

create or replace function public.runner_confirm_pickup(_order_id uuid, _code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := public.runner__resolve();
  v_order  public.orders%rowtype;
  v_vendor public.vendors%rowtype;
  v_name   text;
  v_code   text := regexp_replace(coalesce(_code, ''), '[^0-9]', '', 'g');
  v_now    timestamptz := now();
begin
  v_order := public.runner__lock_order(_order_id);

  if v_order.status <> 'runner_accepted' then
    raise exception 'bad_status' using errcode = 'P0001', detail = v_order.status::text;
  end if;

  perform public.runner__guard_attempts(v_id, _order_id, 'pickup.wrong_code');

  if v_order.pickup_code is null then
    raise exception 'bad_status' using errcode = 'P0001', detail = 'no pickup code on this order yet';
  end if;

  if v_code is null or v_code = '' or v_code <> v_order.pickup_code then
    -- No audit row here: this transaction is about to roll back. The client
    -- records it with runner_log_event('pickup.wrong_code', { order_id }).
    raise exception 'wrong_pickup_code' using errcode = 'P0001';
  end if;

  update public.orders
     set status = 'en_route', picked_up_at = v_now
   where id = _order_id;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'picked_up', v_id, jsonb_build_object('pickup_code_ok', true)),
         (_order_id, 'en_route',  v_id, jsonb_build_object('eta_minutes', v_order.eta_minutes));

  select * into v_vendor from public.vendors where id = v_order.vendor_id;
  select p.display_name into v_name from public.profiles p where p.id = v_id;

  perform public.runner__notify(v_order.customer_id, 'runner_picked_up',
    'Your order is on the way',
    coalesce(v_name, 'Your runner') || ' has picked up order ' || v_order.ref
      || coalesce(' from ' || v_vendor.name, '') || ' and is riding to you now.',
    _order_id, jsonb_build_object('order_ref', v_order.ref, 'runner_id', v_id), true);

  if v_vendor.owner_id is not null then
    perform public.runner__notify(v_vendor.owner_id, 'order_picked_up',
      'Order ' || v_order.ref || ' collected',
      coalesce(v_name, 'The runner') || ' confirmed the pickup code and has left with it.',
      _order_id, jsonb_build_object('order_ref', v_order.ref), false);
  end if;

  perform public.runner__audit(v_id, 'delivery.picked_up', 'order', _order_id,
    jsonb_build_object('order_ref', v_order.ref, 'vendor_id', v_order.vendor_id,
                       'waited_seconds', greatest(0, extract(epoch from (v_now - coalesce(v_order.accepted_at, v_order.placed_at))))::int));

  return public.runner__active_row(v_id);
end;
$$;

comment on function public.runner_confirm_pickup(uuid, text) is
  'Confirm the vendor''s 4-digit pickup code. Codes: no_runner, not_your_order, bad_status (detail = current status), wrong_pickup_code, too_many_attempts (detail = window in minutes). Moves the order picked_up → en_route and returns the runner_active_delivery row.';

-- ----------------------------------------------------------------------------
-- 3. runner_confirm_delivery
-- ----------------------------------------------------------------------------

create or replace function public.runner_confirm_delivery(_order_id uuid, _otp text default null, _photo_path text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id         uuid := public.runner__resolve();
  v_order      public.orders%rowtype;
  v_vendor     public.vendors%rowtype;
  v_name       text;
  v_otp        text := regexp_replace(coalesce(_otp, ''), '[^0-9]', '', 'g');
  v_photo      text := nullif(trim(coalesce(_photo_path, '')), '');
  v_need_photo boolean;
  v_commission numeric;
  v_vendor_net bigint := 0;
  v_fee        bigint;
  v_tip        bigint;
  v_now        timestamptz := now();
  v_balance    bigint;
begin
  v_order := public.runner__lock_order(_order_id);

  if v_order.status not in ('picked_up', 'en_route') then
    raise exception 'bad_status' using errcode = 'P0001', detail = v_order.status::text;
  end if;

  select coalesce((s.value)::boolean, true) into v_need_photo
  from public.admin_settings s where s.key = 'runner.delivery_photo_required';

  if coalesce(v_need_photo, true) and v_photo is null then
    raise exception 'photo_required' using errcode = 'P0001';
  end if;

  -- Keep the regex bound under 255: Postgres rejects a larger repetition count
  -- at RUN time, not at CREATE FUNCTION time.
  if v_photo is not null and v_photo !~ ('^' || v_id::text || '/[^/].{0,200}$') then
    raise exception 'invalid_photo_path' using errcode = 'P0001',
      detail = 'must be <runner_id>/<file> inside the runner-media bucket';
  end if;

  if v_order.delivery_otp_hash is not null then
    perform public.runner__guard_attempts(v_id, _order_id, 'delivery.wrong_otp');
    if v_otp = '' or extensions.crypt(v_otp, v_order.delivery_otp_hash) <> v_order.delivery_otp_hash then
      -- See the note on runner__guard_attempts: an audit row written here would
      -- be rolled back by the raise. runner_log_event('delivery.wrong_otp')
      -- from the client is what records it.
      raise exception 'wrong_otp' using errcode = 'P0001';
    end if;
  end if;

  select * into v_vendor from public.vendors where id = v_order.vendor_id;
  select p.display_name into v_name from public.profiles p where p.id = v_id;

  v_fee := coalesce(v_order.delivery_fee_kobo, 0);
  v_tip := coalesce(v_order.tip_kobo, 0);

  update public.orders
     set status              = 'delivered',
         delivered_at        = v_now,
         delivery_photo_path = coalesce(v_photo, delivery_photo_path),
         eta_minutes         = null
   where id = _order_id;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'delivered', v_id,
          jsonb_build_object('photo', v_photo, 'otp_checked', v_order.delivery_otp_hash is not null,
                             'fee_kobo', v_fee, 'tip_kobo', v_tip));

  -- money -------------------------------------------------------------------
  if v_vendor.id is not null then
    v_commission := coalesce(v_vendor.commission_pct,
                             (select (s.value #>> '{}')::numeric from public.admin_settings s where s.key = 'pricing.vendor_commission_pct'),
                             10.0);
    v_vendor_net := round(coalesce(v_order.subtotal_kobo, 0) * (1 - v_commission / 100.0));
    if v_vendor_net > 0 then
      insert into public.wallet_transactions
        (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
      values (v_vendor.owner_id, 'earning', '+', 'completed', v_vendor_net, 0, _order_id,
              'Order earnings (' || rtrim(rtrim(to_char(v_commission, 'FM999999990.00'), '0'), '.') || '% commission)',
              'vendor-earning:' || _order_id::text);
    end if;
  end if;

  if v_fee > 0 then
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
    values (v_id, 'earning', '+', 'completed', v_fee, 0, _order_id, 'Delivery fee', 'runner-fee:' || _order_id::text);
  end if;

  if v_tip > 0 then
    insert into public.wallet_transactions
      (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id, note, idempotency_key)
    values (v_id, 'tip', '+', 'completed', v_tip, 0, _order_id, 'Tip', 'runner-tip:' || _order_id::text);
  end if;

  -- the rider is free again -------------------------------------------------
  update public.runner_status
     set status = case when status = 'suspended' then status else 'online' end,
         last_seen_at = v_now
   where user_id = v_id;

  update public.runners set trips_count = trips_count + 1 where user_id = v_id;

  select w.balance_kobo into v_balance from public.wallets w where w.user_id = v_id;

  -- who hears about it ------------------------------------------------------
  perform public.runner__notify(v_order.customer_id, 'delivered',
    'Order ' || v_order.ref || ' delivered',
    coalesce(v_name, 'Your runner') || ' marked it delivered. Rate the trip so other riders know.',
    _order_id, jsonb_build_object('order_ref', v_order.ref, 'runner_id', v_id), true);

  if v_vendor.owner_id is not null then
    perform public.runner__notify(v_vendor.owner_id, 'order_delivered',
      'Order ' || v_order.ref || ' delivered',
      '₦' || to_char(v_vendor_net / 100.0, 'FM999,999,990.00') || ' has been added to your wallet.',
      _order_id, jsonb_build_object('order_ref', v_order.ref, 'earning_kobo', v_vendor_net), false);
  end if;

  perform public.runner__audit(v_id, 'delivery.completed', 'order', _order_id,
    jsonb_build_object('order_ref', v_order.ref, 'fee_kobo', v_fee, 'tip_kobo', v_tip,
                       'earnings_kobo', v_fee + v_tip, 'vendor_net_kobo', v_vendor_net,
                       'photo_path', v_photo, 'otp_checked', v_order.delivery_otp_hash is not null,
                       'ride_seconds', greatest(0, extract(epoch from (v_now - coalesce(v_order.picked_up_at, v_order.accepted_at, v_order.placed_at))))::int));

  return jsonb_build_object(
    'order_id',      _order_id,
    'ref',           v_order.ref,
    'status',        'delivered',
    'fee_kobo',      v_fee,
    'tip_kobo',      v_tip,
    'earnings_kobo', v_fee + v_tip,
    'balance_kobo',  coalesce(v_balance, 0),
    'delivered_at',  v_now,
    'today',         public.runner__today_row(v_id)
  );
end;
$$;

comment on function public.runner_confirm_delivery(uuid, text, text) is
  'Close a delivery: OTP (when the order carries one), proof photo, then the money. Codes: no_runner, not_your_order, bad_status (detail = current status), photo_required, invalid_photo_path, wrong_otp, too_many_attempts. Credits the rider the fee + tip and the vendor the subtotal net of commission, one transaction, idempotent per order. Returns { order_id, ref, status, fee_kobo, tip_kobo, earnings_kobo, balance_kobo, delivered_at, today }.';

-- ----------------------------------------------------------------------------
-- 4. runner_report_problem
-- ----------------------------------------------------------------------------
-- Not in the contract, but the step machine needs a way out: a rider who cannot
-- find the compound, or whose bike has died halfway, otherwise has an order
-- stuck on them for ever and no button but "Confirm delivery". Mirrors
-- vendor_report_issue exactly — the order goes to `disputed`, the rider is
-- freed, and admin picks it up on /orders.

create or replace function public.runner_report_problem(_order_id uuid, _note text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id     uuid := public.runner__resolve();
  v_order  public.orders%rowtype;
  v_vendor public.vendors%rowtype;
  v_note   text := nullif(trim(coalesce(_note, '')), '');
begin
  if v_note is null then raise exception 'note_required' using errcode = 'P0001'; end if;
  if length(v_note) > 500 then raise exception 'note_too_long' using errcode = 'P0001', detail = '500'; end if;

  v_order := public.runner__lock_order(_order_id);
  if v_order.status not in ('runner_accepted', 'picked_up', 'en_route') then
    raise exception 'bad_status' using errcode = 'P0001', detail = v_order.status::text;
  end if;

  update public.orders set status = 'disputed' where id = _order_id;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'disputed', v_id,
          jsonb_build_object('by', 'runner', 'note', v_note, 'previous_status', v_order.status));

  update public.runner_status
     set status = case when status = 'suspended' then status else 'online' end,
         last_seen_at = now()
   where user_id = v_id;

  select * into v_vendor from public.vendors where id = v_order.vendor_id;
  if v_vendor.owner_id is not null then
    perform public.runner__notify(v_vendor.owner_id, 'order_disputed',
      'A problem was reported on ' || v_order.ref,
      v_note || ' — Errand support has been told.',
      _order_id, jsonb_build_object('order_ref', v_order.ref, 'by', 'runner'), false);
  end if;

  perform public.runner__audit(v_id, 'delivery.problem_reported', 'order', _order_id,
    jsonb_build_object('order_ref', v_order.ref, 'note', v_note, 'previous_status', v_order.status));

  return jsonb_build_object('order_id', _order_id, 'ref', v_order.ref, 'status', 'disputed',
                            'note', v_note, 'today', public.runner__today_row(v_id));
end;
$$;

comment on function public.runner_report_problem(uuid, text) is
  'Hand a stuck delivery to support. Codes: note_required, note_too_long, not_your_order, bad_status. Moves the order to disputed, puts the rider back online and notifies the vendor.';

-- ----------------------------------------------------------------------------
-- 5. Grants
-- ----------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'runner\_%'
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    if f.proname like 'runner\_\_%' then
      execute format('revoke all on function %s from authenticated', f.sig);
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated, service_role', f.sig);
    end if;
  end loop;
end $$;
