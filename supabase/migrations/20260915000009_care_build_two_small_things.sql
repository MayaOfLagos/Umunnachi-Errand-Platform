-- Two small things the customer agent found by using the care build.
--
-- 1. `customer_dispute_order`'s window hint read "within 48. hours": the
--    `FM999990.9` format keeps its decimal point for a whole number. Fixed by
--    editing the function's own source rather than retyping it — the house
--    rule for touching a large existing function (docs/care-build/02-GUIDELINES).
--
-- 2. An invitee could not read the name of the person whose code they used:
--    `profiles_self_read` is `id = auth.uid()`, so after the apply drawer
--    closed the profile could only say "Invited with IFEOMA70". One definer
--    function returns the invitee's own referral row with the referrer's
--    first name — the first name only, which is what the code is minted from
--    anyway, so nothing new is disclosed. docs/care-build/05-REQUESTS.md.

-- 1. the hint ---------------------------------------------------------------

do $$
declare
  v_src text;
begin
  v_src := pg_get_functiondef('public.customer_dispute_order(uuid, text, text, text)'::regprocedure);
  if position($x$trim(to_char(v_hours, 'FM999990.9'))$x$ in v_src) = 0 then
    raise exception 'customer_dispute_order: hint expression not found; nothing changed';
  end if;
  v_src := replace(
    v_src,
    $x$trim(to_char(v_hours, 'FM999990.9'))$x$,
    $x$rtrim(rtrim(to_char(v_hours, 'FM999990.9'), '0'), '.')$x$
  );
  execute v_src;
end
$$;

-- 2. who invited me ----------------------------------------------------------

create or replace function public.customer_my_referral()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select r.code_used,
         r.status,
         r.created_at,
         r.rewarded_at,
         split_part(coalesce(nullif(trim(p.display_name), ''), 'Your friend'), ' ', 1) as referrer_first_name
    into v_row
    from public.referrals r
    join public.profiles p on p.id = r.referrer_id
   where r.invitee_id = v_uid
   limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'code',                v_row.code_used,
    'status',              v_row.status,
    'referrer_first_name', v_row.referrer_first_name,
    'applied_at',          v_row.created_at,
    'rewarded_at',         v_row.rewarded_at
  );
end;
$$;

revoke all on function public.customer_my_referral() from public, anon;
grant execute on function public.customer_my_referral() to authenticated;

comment on function public.customer_my_referral() is
  'The caller''s own referral as an invitee, with the referrer''s first name — the one piece of another profile an invitee may see, and the one the code already carries. Null when no code was applied. Returns { code, status, referrer_first_name, applied_at, rewarded_at }.';
