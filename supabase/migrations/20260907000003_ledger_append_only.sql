-- Batch 3 support: keep the wallet ledger append-only.
-- ============================================================================
-- admin_mark_payout (batch 2) marked the reserved debit `reversed` AND wrote a
-- compensating credit. With balances derived from completed rows only, that
-- double-counts in admin_wallet_ledger / admin_wallet_recon and edits an
-- append-only table (DATA-MODEL.md non-negotiable #4). A reversal is now a
-- new compensating '+' row (type 'payout', note 'payout reversed') and the
-- original debit stays `completed`; "already reversed" = a compensating row
-- exists for the payout.
-- ============================================================================

set local search_path = public, extensions;

create or replace function public.admin_mark_payout(
  _payout_id    uuid,
  _status       public.payout_status,
  _external_ref text default null,
  _note         text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_payout public.payouts%rowtype;
  v_debit  public.wallet_transactions%rowtype;
  v_row    jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;

  select * into v_payout from public.payouts where id = _payout_id for update;
  if not found then raise exception 'payout_not_found' using errcode = 'P0001'; end if;
  if v_payout.status in ('paid', 'cancelled') then raise exception 'payout_terminal' using errcode = 'P0001'; end if;
  if _status = 'pending' then raise exception 'bad_status' using errcode = 'P0001'; end if;

  if _status = 'processing' then
    update public.payouts
       set status = 'processing',
           processed_at = coalesce(processed_at, now()),
           failure_reason = _note,
           external_ref = coalesce(_external_ref, external_ref)
     where id = _payout_id;
  elsif _status = 'paid' then
    update public.payouts
       set status = 'paid',
           paid_at = now(),
           processed_at = coalesce(processed_at, now()),
           failure_reason = null,
           external_ref = coalesce(_external_ref, external_ref)
     where id = _payout_id;
  else -- failed / cancelled: release the reserved funds with a compensating row
    update public.payouts
       set status = _status,
           failure_reason = _note,
           processed_at = coalesce(processed_at, now()),
           external_ref = coalesce(_external_ref, external_ref)
     where id = _payout_id;

    select * into v_debit from public.wallet_transactions
     where related_payout_id = _payout_id and direction = '-' and status = 'completed'
     order by created_at desc limit 1;
    if found and not exists (
      select 1 from public.wallet_transactions
      where related_payout_id = _payout_id and direction = '+' and status = 'completed'
    ) then
      insert into public.wallet_transactions
        (wallet_id, type, direction, status, amount_kobo, balance_after, related_payout_id, note, actor_id, idempotency_key)
      values
        (v_debit.wallet_id, 'payout', '+', 'completed', v_debit.amount_kobo, 0, _payout_id, 'payout reversed', auth.uid(),
         'payout-reversal:' || v_debit.id::text);
    end if;
  end if;

  select to_jsonb(x) into v_row from public.admin_payouts x where x.id = _payout_id;
  perform public.admin__audit('payout.marked_' || _status::text, 'payout', _payout_id, to_jsonb(v_payout),
                              v_row || jsonb_build_object('note', _note));
  return v_row;
end;
$$;

-- ----------------------------------------------------------------------------
-- R-Amara-2: admins may insert their own audit rows from server actions that
-- write tables directly (adminAction({ audit })) instead of calling an RPC.
-- ----------------------------------------------------------------------------

drop policy if exists audit_log_admin_insert on public.audit_log;
create policy audit_log_admin_insert on public.audit_log
  for insert to authenticated
  with check (public.has_role(auth.uid(), 'admin') and actor_id = auth.uid());
