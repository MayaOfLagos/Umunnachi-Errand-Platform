-- The customer wallet is spend-only. Permanently, and it says so.
-- ============================================================================
-- Owner-answers build, R4. Owner decision D2 (question F7), in his own words:
--
--   "Customer will never withdraw, only spend on the platform."
--
-- This was already true by omission: no customer withdrawal was ever built, so
-- a customer who asked got whatever refusal happened to be nearest -- in the
-- app, a drawer telling them to contact support about a thing support cannot
-- do either. Omission is not a decision, and it reads as "not yet".
--
-- So the decision gets a key and a name:
--
--   wallet.customer_withdrawals_enabled   false, and false is the answer
--
-- and the customer's own payout RPC exists solely to refuse with a code that
-- says which of the two it is:
--
--   withdrawals_not_offered   the decision. What every customer gets.
--   withdrawals_not_built     if an admin ever turns the key on. The key is
--                             honoured -- it does not silently keep refusing
--                             for the old reason -- but turning it on does not
--                             conjure a payout path, a bank account form or a
--                             KYC check for customers, none of which exist.
--                             Whoever flips it is told exactly that.
--
-- WHY A FUNCTION THAT ONLY REFUSES. Because the alternative is nothing at all,
-- and nothing at all is what made this ambiguous in the first place. A customer
-- app, a support script or the next agent looking for "how does a customer
-- withdraw" now finds one answer with the reason attached, instead of inferring
-- a policy from an absence.
--
-- The rider's and the stall's payouts are untouched: they earn money and they
-- take it out, which is a different question with a different answer.
-- ============================================================================

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('wallet.customer_withdrawals_enabled', 'false'::jsonb,
   'Whether a customer may take money out of their Errand wallet to a bank. False, and false is the decision the owner took on 19 September 2026 — not a stage, not "not yet". A customer wallet is for spending on Errand: money that goes in as a top-up or comes back as a refund is spent on another order. Riders and stalls are unaffected; they are paid out on the Payments tab. Turning this on would not build a customer payout path — there is none — so the refusal simply changes its reason.',
   true, false)
on conflict (key) do nothing;

create or replace function public.wallet__customer_withdrawals_enabled()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select coalesce(
    (select (s.value #>> '{}')::boolean
       from public.admin_settings s
      where s.key = 'wallet.customer_withdrawals_enabled'
        and jsonb_typeof(s.value) = 'boolean'),
    false);
$$;

comment on function public.wallet__customer_withdrawals_enabled() is
  'wallet.customer_withdrawals_enabled. False is the decision (owner answer F7, 2026-09-19), and false is what a missing or empty row reads as.';

revoke all on function public.wallet__customer_withdrawals_enabled() from public, anon, authenticated;
grant execute on function public.wallet__customer_withdrawals_enabled() to service_role;

create or replace function public.customer_request_payout(_amount_kobo bigint default null, _bank_account_id uuid default null)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  if public.wallet__customer_withdrawals_enabled() then
    raise exception 'withdrawals_not_built' using errcode = 'P0001',
      detail = 'wallet.customer_withdrawals_enabled is on, but no customer payout path exists',
      hint = 'Turning the setting on does not create one. A customer payout needs a bank account on the profile, a payout record, an approval queue and a KYC check — none of which are built for customers, because the owner decided the wallet is spend-only. Turn the setting back off, or commission the work.';
  end if;

  raise exception 'withdrawals_not_offered' using errcode = 'P0001',
    detail = 'wallet.customer_withdrawals_enabled is false',
    hint = 'An Errand wallet is for spending on Errand. Money in it — a top-up, or a refund — goes towards your next order, and it never expires. It cannot be moved to a bank, and support cannot move it either.';
end;
$$;

comment on function public.customer_request_payout(bigint, uuid) is
  'Always refuses. withdrawals_not_offered while wallet.customer_withdrawals_enabled is false, which is the owner''s decision of 2026-09-19 and not a stage; withdrawals_not_built if somebody turns that key on, because no customer payout path exists. It is here so the answer to "how does a customer withdraw" is a sentence rather than an absence.';

revoke all on function public.customer_request_payout(bigint, uuid) from public, anon;
grant execute on function public.customer_request_payout(bigint, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Assert it refuses, here, rather than trusting the file.
-- ---------------------------------------------------------------------------

do $$
declare
  v_uid uuid;
  v_err text;
  v_hint text;
begin
  if public.wallet__customer_withdrawals_enabled() then
    raise exception 'wallet.customer_withdrawals_enabled did not ship false';
  end if;

  select o.customer_id into v_uid from public.orders o where o.customer_id is not null limit 1;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_uid::text, 'role', 'authenticated')::text, true);
  begin
    perform public.customer_request_payout(100000, null);
    v_err := 'RETURNED';
  exception when others then
    get stacked diagnostics v_err = message_text, v_hint = pg_exception_hint;
  end;
  perform set_config('request.jwt.claims', '', true);

  if v_err <> 'withdrawals_not_offered' then
    raise exception 'customer_request_payout answered % instead of withdrawals_not_offered', v_err;
  end if;
  raise notice 'R4: customer_request_payout refuses with withdrawals_not_offered — %', left(v_hint, 60);
end;
$$;
