-- A customer who signs up in the live app gets the customer role.
--
-- Until now `role = 'customer'` was written in two places only: the demo seed
-- and `admin_grant_role`. `handle_new_user` inserts a profile and nothing
-- else, and it cannot be the place to grant the role: riders and stall owners
-- come through the same phone-OTP door, and their roles are granted by their
-- own onboarding, after review. A default there would make every applicant a
-- customer and hand them a referral code the contract says they do not get.
--
-- So the customer app claims the role itself, once, after a successful
-- sign-in. Idempotent: a caller who already holds any role is left alone, so a
-- rider who opens the customer app does not become a customer by accident,
-- and a customer calling it twice gets one row. The referral-code trigger on
-- `user_roles` (20260915000005) fires on the insert, so the code exists before
-- the profile page renders.
--
-- Found by the care build's DB agent (docs/care-build/04-FINDINGS.md, DB
-- agent, finding 2).

create or replace function public.customer_claim_role()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid     uuid := auth.uid();
  v_had     boolean;
  v_claimed boolean := false;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- Two taps on Verify must not race into two inserts.
  perform pg_advisory_xact_lock(hashtext('customer_claim_role'), hashtext(v_uid::text));

  select exists (select 1 from public.user_roles r where r.user_id = v_uid) into v_had;

  if not v_had then
    insert into public.user_roles (user_id, role)
    values (v_uid, 'customer')
    on conflict do nothing;
    v_claimed := true;
  end if;

  return jsonb_build_object('user_id', v_uid, 'claimed', v_claimed, 'had_role', v_had);
end;
$$;

revoke all on function public.customer_claim_role() from public, anon;
grant execute on function public.customer_claim_role() to authenticated;

comment on function public.customer_claim_role() is
  'Called by the customer app once after sign-in. Grants the customer role to a caller who holds no role at all, which also mints their referral code (trigger on user_roles). Idempotent; a rider or vendor owner keeps their own role. Returns { user_id, claimed, had_role }.';
