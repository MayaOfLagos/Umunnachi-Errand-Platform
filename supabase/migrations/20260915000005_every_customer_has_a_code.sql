-- Every customer gets a referral code, from the moment they become one.
-- ============================================================================
-- Care build, contract §5a. `referral_codes` has existed since
-- `20260905000009` and 15 of the 40 customers hold one, every one of them put
-- there by `scripts/seed-demo.mjs`. Nothing in the application has ever minted
-- a code, so the other 25 -- and everybody who has signed up since -- have a
-- referral screen with nothing on it.
--
-- WHERE THE TRIGGER GOES, AND WHAT I FOUND LOOKING FOR IT
--
-- The contract says to hook "where the `customer` role is written (`user_roles`
-- insert in the signup path, or `handle_new_user`)". Both halves of that turn
-- out to be interesting:
--
--   * `handle_new_user` inserts a profile and nothing else. It cannot be the
--     hook: it fires for every new auth user, and a rider and a vendor owner
--     sign up through exactly the same phone-OTP door as a customer. A trigger
--     there would hand a code to people the contract says get none.
--   * The `customer` role is written in exactly two places in the whole
--     repository: `scripts/seed-demo.mjs` and `admin_grant_role`. The customer
--     app's signup path does not write it. All 65 profiles carry a role and the
--     three sets are disjoint -- no rider or vendor owner is also a customer --
--     so `user_roles.role = 'customer'` is a clean, complete definition of
--     "is a customer" in this database, and it is the hook.
--
--     That the live signup path never writes that row is a real hole, and it is
--     not this migration's to fill (it would be the customer app's signup, and
--     I own nothing under `apps/`). It is written up in `04-FINDINGS.md`. The
--     moment somebody closes it, this trigger fires for every new customer with
--     no further change.
--
-- SHAPE OF A CODE. First name, letters only, upper-cased, at most eight
-- characters, then two digits: TOCHUKWU42. A customer with no usable name gets
-- ERRAND42. Twenty attempts at two digits, then four, which gives a hundred and
-- then ten thousand slots per first name -- and Umunnachi will run out of
-- Chinedus long before it runs out of Chinedu codes.
-- ============================================================================

set local search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1. The mint
-- ----------------------------------------------------------------------------
-- Idempotent by construction: a user who already has a code gets that code back
-- and nothing is written. The `unique_violation` handler has to distinguish two
-- collisions that look identical from the outside -- the code is taken, or this
-- user got a code on another connection a millisecond ago -- and the second one
-- is a success, not a retry.

create or replace function public.referral__mint_code(_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_existing text;
  v_name     text;
  v_base     text;
  v_code     text;
  v_digits   int;
  i          int;
begin
  if _user_id is null then return null; end if;

  select code into v_existing from public.referral_codes where user_id = _user_id;
  if v_existing is not null then return v_existing; end if;

  select p.display_name into v_name from public.profiles p where p.id = _user_id;

  v_base := left(upper(regexp_replace(split_part(coalesce(v_name, ''), ' ', 1), '[^A-Za-z]', '', 'g')), 8);
  if coalesce(v_base, '') = '' then v_base := 'ERRAND'; end if;

  -- Two digits for the first twenty tries, four after that.
  for i in 1..40 loop
    v_digits := case when i <= 20 then 2 else 4 end;
    v_code := v_base || lpad(floor(random() * power(10, v_digits))::int::text, v_digits, '0');

    begin
      insert into public.referral_codes (code, user_id) values (v_code, _user_id);
      return v_code;
    exception when unique_violation then
      -- Which unique index? If this user now has a code, somebody else minted
      -- it concurrently and we are done. Otherwise the code was taken; go again.
      select code into v_existing from public.referral_codes where user_id = _user_id;
      if v_existing is not null then return v_existing; end if;
    end;
  end loop;

  raise exception 'referral_code_exhausted' using errcode = 'P0001', detail = v_base,
    hint = 'Forty attempts at a code for this name all collided. That should be impossible; look at referral_codes.';
end;
$fn$;

comment on function public.referral__mint_code(uuid) is
  'Mint this user''s referral code -- first name in letters, upper-cased, at most eight characters, plus two digits (four after twenty collisions) -- or return the one they already have. Idempotent and concurrency-safe. Internal: revoked from anon and authenticated; codes are minted by trigger, never on request.';

revoke all on function public.referral__mint_code(uuid) from public, anon, authenticated;
grant execute on function public.referral__mint_code(uuid) to service_role;

-- ----------------------------------------------------------------------------
-- 2. The trigger
-- ----------------------------------------------------------------------------
-- After insert, not before: the role row must exist before the code does, so a
-- failed grant cannot leave a code behind. Statement-level would be cheaper and
-- is wrong -- `admin_grant_role` inserts one row at a time and the seed inserts
-- hundreds, and this has to work for both.

create or replace function public.referral__mint_on_customer_role()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $fn$
begin
  if new.role = 'customer' then
    perform public.referral__mint_code(new.user_id);
  end if;
  return new;
end;
$fn$;

comment on function public.referral__mint_on_customer_role() is
  'Mints a referral code the moment someone becomes a customer. Vendors and riders are not customers and get none.';

revoke all on function public.referral__mint_on_customer_role() from public, anon, authenticated;

drop trigger if exists user_roles_mint_referral_code on public.user_roles;
create trigger user_roles_mint_referral_code
  after insert on public.user_roles
  for each row execute function public.referral__mint_on_customer_role();

-- ----------------------------------------------------------------------------
-- 3. The 25 who are already customers
-- ----------------------------------------------------------------------------

do $backfill$
declare
  r     record;
  v_n   int := 0;
  v_last text;
begin
  for r in
    select ur.user_id
      from public.user_roles ur
     where ur.role = 'customer'
       and not exists (select 1 from public.referral_codes rc where rc.user_id = ur.user_id)
     order by ur.user_id
  loop
    v_last := public.referral__mint_code(r.user_id);
    v_n := v_n + 1;
  end loop;

  raise notice 'minted % referral code(s) for existing customers (last: %)', v_n, coalesce(v_last, '-');
end $backfill$;

-- ----------------------------------------------------------------------------
-- 4. Prove it on the way past
-- ----------------------------------------------------------------------------

do $sanity$
declare
  v_missing int;
  v_wrong   int;
  v_probe   uuid;
begin
  select count(*) into v_missing
    from public.user_roles ur
   where ur.role = 'customer'
     and not exists (select 1 from public.referral_codes rc where rc.user_id = ur.user_id);
  if v_missing <> 0 then
    raise exception '% customer(s) still have no referral code', v_missing;
  end if;

  select count(*) into v_wrong
    from public.referral_codes rc
   where not exists (select 1 from public.user_roles ur
                      where ur.user_id = rc.user_id and ur.role = 'customer');
  if v_wrong <> 0 then
    raise exception '% referral code(s) belong to somebody who is not a customer', v_wrong;
  end if;

  -- The trigger, fired for real and rolled back inside this transaction: grant
  -- the customer role to a rider who does not have it, check a code appeared,
  -- and undo both. Proving the trigger exists is not proving it fires.
  select ur.user_id into v_probe
    from public.user_roles ur
   where ur.role = 'runner'
     and not exists (select 1 from public.user_roles u2 where u2.user_id = ur.user_id and u2.role = 'customer')
   limit 1;

  if v_probe is not null then
    insert into public.user_roles (user_id, role) values (v_probe, 'customer');
    if not exists (select 1 from public.referral_codes rc where rc.user_id = v_probe) then
      raise exception 'the trigger did not mint a code for a new customer';
    end if;
    delete from public.referral_codes where user_id = v_probe;
    delete from public.user_roles where user_id = v_probe and role = 'customer';
  end if;

  raise notice 'every customer has exactly one code, nobody else has one, and the trigger fires';
end $sanity$;
