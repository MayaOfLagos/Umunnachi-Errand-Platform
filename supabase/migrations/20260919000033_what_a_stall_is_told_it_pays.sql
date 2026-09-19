-- Owner-answers build, G8 — owner answers F24 and F25 (decision D6).
--
-- What a stall is told it pays, and who is allowed to hear it.
--
-- F24. There is no activation fee. There never was one, but "there is no fee"
--      has only ever been true by omission -- no code charged one, so nobody
--      could be told in writing that none exists. `pricing.vendor_activation_-
--      fee_kobo` ships at 0 and is public, so the stall terms can state the
--      number instead of the absence of one, and an owner who later decides to
--      charge has one row to change rather than a paragraph to rewrite.
--
-- F25. The standard commission is shown to applicants and to signed-in stalls,
--      and never publicly. `pricing.publish_commission` names that policy:
--      `applicants` (how it ships), `public`, or `hidden`.
--
-- AND THE PART THAT WAS ACTUALLY BROKEN. "Never expose a negotiated per-stall
-- rate to anyone but that stall" was not true. `public.vendors` carries a
-- table-level SELECT grant to `authenticated`, and `commission_pct` is a column
-- on it, so any signed-in customer could read what any stall had negotiated:
--
--   GET /rest/v1/vendors?select=id,name,commission_pct   200 OK
--
-- as a QA customer, on this project, today. Two of the twelve stalls have a
-- negotiated rate. In a village where the stall owners all know each other,
-- that is the single worst row in the database to leak, and the catalogue view
-- deliberately left the column out while the base table handed it to anyone who
-- asked for it by name (customer build, 06-FINDINGS).
--
-- The fix is a column grant. A column-level REVOKE does nothing while a
-- table-level SELECT grant is held, so the table grant goes and a
-- column-by-column grant replaces it -- built from the catalogue, so this
-- migration does not have to be right about the column list, only about the one
-- column it leaves out. THE COST, SAID OUT LOUD: a column added to
-- public.vendors after this is NOT readable by `authenticated` until somebody
-- grants it. That is the price of the leak being closed, and it is cheaper than
-- the leak.
--
-- The two admin views that show the negotiated rate keep showing it, through a
-- security-definer helper that answers for the stall's own owner and for an
-- admin and returns null to everybody else. They stay security_invoker, so RLS
-- still decides which rows an admin sees.

create or replace function pg_temp.oa_edit_view(_view regclass, _old text[], _new text[])
returns void
language plpgsql
as $$
declare
  v_src  text;
  v_out  text;
  v_opts text;
  i      int;
  n      int;
begin
  perform set_config('search_path', 'public, extensions', true);
  v_src := replace(pg_get_viewdef(_view, true), E'\r', '');
  v_out := v_src;
  for i in 1 .. coalesce(array_length(_old, 1), 0) loop
    n := (length(v_out) - length(replace(v_out, _old[i], ''))) / greatest(length(_old[i]), 1);
    if n <> 1 then
      raise exception 'oa_edit_view %: anchor % occurs % times, expected once: %', _view, i, n, left(_old[i], 160);
    end if;
    v_out := replace(v_out, _old[i], _new[i]);
  end loop;
  if v_out = v_src then raise exception 'oa_edit_view %: no change', _view; end if;
  select array_to_string(c.reloptions, ', ') into v_opts from pg_class c where c.oid = _view;
  execute format('create or replace view %s%s as %s', _view,
                 case when v_opts is not null then ' with (' || v_opts || ')' else '' end, v_out);
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. The two settings
-- ----------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('pricing.vendor_activation_fee_kobo', '0'::jsonb,
   'What a stall pays Errand to be listed, once, in kobo. Zero, which is how it ships and what every stall on the platform has been charged: nothing. It is a row rather than a sentence so the stall terms can state the number, and so an owner who decides to charge one has somewhere to put it.',
   true, false),
  ('pricing.publish_commission', '"applicants"'::jsonb,
   'Who may be shown the standard vendor commission. "applicants" -- how it ships -- shows it to anyone signed in, which is every applicant and every stall, and to nobody who is not. "public" shows it to anybody, signed in or not. "hidden" shows it to nobody, and a stall still sees its own rate on its own billing page. A rate one stall has negotiated is never shown to anyone but that stall, whatever this is set to.',
   true, false)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- 2. A negotiated rate, answered only for the stall itself and for an admin
-- ----------------------------------------------------------------------------

create or replace function public.vendor__commission_pct_for(_vendor_id uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_uid   uuid := auth.uid();
  v_role  text;
  v_owner uuid;
  v_pct   numeric;
begin
  select v.owner_id, v.commission_pct into v_owner, v_pct
    from public.vendors v where v.id = _vendor_id;
  if not found then return null; end if;

  begin
    v_role := coalesce(auth.jwt() ->> 'role', '');
  exception when others then
    v_role := '';
  end;

  -- An internal context (a migration, cron, the settlement path), the service
  -- role, an admin, and the owner of the stall. Nobody else, ever.
  if v_uid is null or v_role = 'service_role'
     or public.has_role(v_uid, 'admin') or v_uid = v_owner then
    return v_pct;
  end if;
  return null;
end;
$fn$;

comment on function public.vendor__commission_pct_for(uuid) is
  'The rate a stall has negotiated, or null when there is none -- and null to every reader who is not that stall''s owner, an admin, the service role or an internal context. It exists so the two admin views can keep showing the negotiated rate after the column itself stopped being readable by `authenticated` (owner answer F25).';

revoke all on function public.vendor__commission_pct_for(uuid) from public, anon;
grant execute on function public.vendor__commission_pct_for(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. The two admin views read the helper instead of the column
-- ----------------------------------------------------------------------------

select pg_temp.oa_edit_view('public.admin_vendors'::regclass,
  array[
$a1$    v.commission_pct,$a1$,
$a2$    COALESCE(v.commission_pct, cfg.platform_commission_pct) AS effective_commission_pct,$a2$
  ],
  array[
$b1$    vendor__commission_pct_for(v.id)::numeric(5,2) AS commission_pct,$b1$,
$b2$    COALESCE(vendor__commission_pct_for(v.id), cfg.platform_commission_pct) AS effective_commission_pct,$b2$
  ]);

select pg_temp.oa_edit_view('public.admin_vendor_billing'::regclass,
  array[
$c1$    v.commission_pct AS vendor_commission_pct,$c1$
  ],
  array[
$d1$    vendor__commission_pct_for(v.id)::numeric(5,2) AS vendor_commission_pct,$d1$
  ]);

-- ----------------------------------------------------------------------------
-- 4. The column stops being readable by everybody who is signed in
-- ----------------------------------------------------------------------------

do $$
declare
  v_cols text;
begin
  -- Every column of public.vendors except the one, read out of the catalogue
  -- rather than typed here: this migration only has to be right about what it
  -- is withholding.
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
    into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'vendors'
    and column_name <> 'commission_pct';

  -- A column REVOKE is silently ineffective while the table-level grant stands,
  -- which is exactly the kind of fix that looks applied and is not.
  execute 'revoke select on public.vendors from authenticated';
  execute format('grant select (%s) on public.vendors to authenticated', v_cols);
end $$;

comment on column public.vendors.commission_pct is
  'The rate this stall has negotiated, or null for the platform rate. NOT readable by `authenticated`: the table-level SELECT grant was replaced by a column-by-column one that leaves this out (owner answer F25, owner-answers G8). Read it through vendor__commission_pct_for, vendor_billing_resolve or vendor_terms, all of which answer only for the stall itself and for an admin. A column added to this table needs its own grant to authenticated.';

-- ----------------------------------------------------------------------------
-- 5. What an applicant and a stall are told
-- ----------------------------------------------------------------------------

create or replace function public.vendor_terms()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $fn$
declare
  v_uid       uuid := auth.uid();
  v_policy    text;
  v_activation bigint;
  v_standard  numeric;
  v_vendor    public.vendors%rowtype;
  v_show      boolean;
begin
  v_policy := coalesce(nullif(public.billing__setting_text('pricing.publish_commission', 'applicants'), ''), 'applicants');
  if v_policy not in ('applicants', 'public', 'hidden') then v_policy := 'applicants'; end if;

  v_activation := greatest(round(public.pricing__setting_num('pricing.vendor_activation_fee_kobo', 0))::bigint, 0);
  v_standard   := public.pricing__setting_num('pricing.vendor_commission_pct', 10.0);

  -- The caller's own stall, if they have one. `vendor__resolve` raises for a
  -- caller with no stall and for anon, and neither is an error here: an
  -- applicant has no stall yet, which is the whole point of them being an
  -- applicant.
  if v_uid is not null then
    select * into v_vendor from public.vendors v where v.owner_id = v_uid order by v.created_at limit 1;
  end if;

  -- The policy decides who is shown the STANDARD rate. A stall's own rate is a
  -- different question and is answered below: they are paying it, so they are
  -- always told it.
  v_show := case v_policy
              when 'public'     then true
              when 'applicants' then v_uid is not null
              else                   false
            end;

  return jsonb_build_object(
    'activation_fee_kobo',      v_activation,
    'publish_commission',       v_policy,
    'commission_visible',       v_show,
    'standard_commission_pct',  case when v_show then v_standard end,
    'vendor_id',                v_vendor.id,
    -- Only ever this caller's own stall, so there is no rate here that belongs
    -- to anybody else.
    'your_commission_pct',      case when v_vendor.id is not null
                                     then coalesce(v_vendor.commission_pct, v_standard) end,
    'your_rate_is_negotiated',  v_vendor.id is not null and v_vendor.commission_pct is not null);
end;
$fn$;

comment on function public.vendor_terms() is
  'What a stall or an applicant is told they will pay (owner answers F24, F25). The activation fee is always given -- it is public and it is zero. The STANDARD commission is given according to pricing.publish_commission: to anyone signed in (how it ships), to everybody, or to nobody. `your_commission_pct` is the caller''s OWN effective rate and is null for anyone who does not own a stall; no rate belonging to another stall can be reached through this function at all.';

revoke all on function public.vendor_terms() from public;
grant execute on function public.vendor_terms() to anon, authenticated, service_role;
