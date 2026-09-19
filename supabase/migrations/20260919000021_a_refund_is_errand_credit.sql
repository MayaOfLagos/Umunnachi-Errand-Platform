-- A refund is Errand credit, and Errand can keep a fee out of it.
-- ============================================================================
-- Owner-answers build, R1 and R3. Owner decision D1 (question F5):
--
--   "Not the recommendation: the platform should HOLD the customer's payment
--    and do the refund itself, so any fee or penalty comes off it."
--
-- WHAT CHANGES, AND WHAT DELIBERATELY DOES NOT
--
-- Nothing about what anyone is OWED. Every split, every percentage and every
-- cap is untouched: `order__cancel_split` still computes the same
-- `refund_kobo`, and both settlement gates still pass with the same numbers
-- (405 delivered / 0 failed, 253 cancelled / 0 failed). What changes is that
-- the refund now passes through one deduction before it reaches the wallet,
-- and that deduction ships at ZERO -- so on every order that exists today the
-- customer receives exactly what they received yesterday.
--
-- THE TWO SETTINGS
--
--   refunds.destination      'wallet' | 'source'. Where a refund is MEANT to
--                            land. It ships 'wallet' and that is the decision,
--                            not a stage. It is carried by the three previews
--                            so no screen has to guess. It does NOT make the
--                            system push money to a card by itself: a card
--                            reversal is `admin_refund_to_source`, an admin
--                            action, and setting this key to 'source' only
--                            changes what the admin dialogs propose.
--   refunds.deduction_kobo   A flat fee or penalty kept out of each refund.
--                            0 today, which is why no amount moves.
--
-- WHERE THE DEDUCTION IS TAKEN
--
-- In `admin__refund_to_wallet`, which is the ONE funnel every refund path
-- already runs through -- `order__fail_no_runner`, `customer_cancel_order`,
-- `admin_cancel_order`, `admin_resolve_dispute` and `admin_issue_refund` all
-- call it, and `order__cancel_split` only calculates. Taking it there means
-- there is exactly one place that can get it wrong.
--
-- Three callers opt OUT by passing `'deduct', false`: `vendor_reject_order`,
-- `vendor_respond_to_order` (decline) and `orders_auto_decline_stale`. A
-- customer whose stall said no, or never answered, did nothing wrong, and the
-- contract does not name those paths. Every other caller deducts.
--
-- HOW THE BOOKS STILL BALANCE
--
-- The wallet row carries the NET credit. The platform ledger carries two rows
-- whose sum is the same as the single row it carried before:
--
--   refund             -gross    (only when there was margin to give back;
--                                 unchanged, still the full refund)
--   refund_deduction   +kept     (the new row, 20260919000020)
--
-- so `settle__components` sees `refunded_kobo` fall by exactly as much as
-- `platform_take_kobo` rises, and a delivered order's drift stays zero. For a
-- cancelled order that never settled, `order__record_retained` now subtracts
-- the deduction rows before writing `cancellation_retained`, so the kept money
-- is counted once and named precisely, instead of disappearing into the
-- catch-all. At a deduction of 0 none of these rows exist at all.
--
-- AND THE CAPS STILL HOLD
--
-- A refund can never exceed what was paid minus what has already been refunded
-- (fix-second R3). "Already refunded" now means the wallet credits PLUS the
-- deductions, because a deduction consumed the customer's money just as surely
-- as a credit did. `order__refundable_kobo`, `order__cancel_split`,
-- `admin_issue_refund` and the funnel itself all read it that way.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- The surgical editor, as 20260918000032 defined it: replace an anchor that
-- must occur exactly once, so a definition that has moved on since this file
-- was written fails loudly instead of being silently overwritten.
-- ---------------------------------------------------------------------------

create or replace function pg_temp.oa_edit_fn(_fn regprocedure, _old text[], _new text[])
returns void
language plpgsql
as $$
declare
  v_src text;
  v_out text;
  i     int;
  n     int;
begin
  perform set_config('search_path', 'public, extensions', true);
  v_src := replace(pg_get_functiondef(_fn), E'\r', '');
  v_out := v_src;
  for i in 1 .. coalesce(array_length(_old, 1), 0) loop
    n := (length(v_out) - length(replace(v_out, _old[i], ''))) / greatest(length(_old[i]), 1);
    if n <> 1 then
      raise exception 'oa_edit_fn %: anchor % occurs % times, expected once: %', _fn, i, n, left(_old[i], 160);
    end if;
    v_out := replace(v_out, _old[i], _new[i]);
  end loop;
  if v_out = v_src then raise exception 'oa_edit_fn %: no change', _fn; end if;
  execute v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. The settings.
-- ---------------------------------------------------------------------------

insert into public.admin_settings (key, value, description, is_public, requires_dual_approval)
values
  ('refunds.destination', '"wallet"'::jsonb,
   'Where a refund is meant to land. Errand credit ("wallet") is the decision the owner took on 19 September 2026: the platform holds the customer''s payment and issues the refund itself, so the money lands instantly and stays inside Errand. "Source" means the admin dialogs propose pushing the money back to the card instead — the system still never does that by itself, because a card reversal is a deliberate admin action (Refund to card on the order).',
   false, false),
  ('refunds.deduction_kobo', '0'::jsonb,
   'A flat fee or penalty kept out of every refund before the customer''s wallet is credited. It is never more than the refund itself, and what is kept is recorded on the platform ledger as "Kept out of refunds", so it is provable. 0 is how it ships and what the platform did before this key existed: at 0 every refund is exactly what it was. A stall that rejects an order, declines it, or never answers does not trigger it — the customer did nothing wrong there.',
   false, false)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 2. The readers. Empty, missing or the wrong type means "today's behaviour":
--    credit the wallet, keep nothing.
-- ---------------------------------------------------------------------------

create or replace function public.refunds__destination()
returns text
language sql
stable security definer
set search_path to 'public'
as $$
  select coalesce(
    (select lower(trim(s.value #>> '{}'))
       from public.admin_settings s
      where s.key = 'refunds.destination'
        and jsonb_typeof(s.value) = 'string'
        and lower(trim(s.value #>> '{}')) in ('wallet', 'source')),
    'wallet');
$$;

comment on function public.refunds__destination() is
  'Where a refund is meant to land, from refunds.destination: wallet (the decision) or source. Anything else, including an empty value, reads as wallet. It never makes the system move money to a card by itself.';

create or replace function public.refunds__deduction_kobo()
returns bigint
language sql
stable security definer
set search_path to 'public'
as $$
  -- Only a number counts. An empty value, a missing row or anything else is 0,
  -- and an admin's 0 is a real 0: both mean "keep nothing", which is the same
  -- answer, so there is no fallback hiding a decision here.
  select coalesce(
    (select greatest(0, round((s.value #>> '{}')::numeric))::bigint
       from public.admin_settings s
      where s.key = 'refunds.deduction_kobo' and jsonb_typeof(s.value) = 'number'),
    0::bigint);
$$;

comment on function public.refunds__deduction_kobo() is
  'The flat fee kept out of a refund, from refunds.deduction_kobo. 0 today, so every refund is unchanged.';

create or replace function public.refund__deduction_for(_gross_kobo bigint, _extra jsonb default '{}'::jsonb)
returns bigint
language sql
stable security definer
set search_path to 'public'
as $$
  -- Never more than the refund itself, never below zero, and never at all when
  -- the caller passed 'deduct', false -- the stall-side paths, where the
  -- customer did nothing to be charged for.
  select case
           when coalesce(_extra ->> 'deduct', 'true') = 'false' then 0::bigint
           else least(public.refunds__deduction_kobo(), greatest(coalesce(_gross_kobo, 0), 0))
         end;
$$;

comment on function public.refund__deduction_for(bigint, jsonb) is
  'What refunds.deduction_kobo keeps out of a refund of this size. Zero when the caller opted out with {"deduct": false}.';

create or replace function public.order__refund_deducted_kobo(_order_id uuid)
returns bigint
language sql
stable security definer
set search_path to 'public'
as $$
  select coalesce((select sum(pl.signed_kobo)
                     from public.platform_ledger pl
                    where pl.related_order_id = _order_id
                      and pl.source = 'refund_deduction'), 0)::bigint;
$$;

comment on function public.order__refund_deducted_kobo(uuid) is
  'What Errand has kept out of this order''s refunds. Counts against the refundable balance exactly like a credit does: the customer''s money left their side either way.';

revoke all on function public.refunds__destination() from public, anon, authenticated;
revoke all on function public.refunds__deduction_kobo() from public, anon, authenticated;
revoke all on function public.refund__deduction_for(bigint, jsonb) from public, anon, authenticated;
revoke all on function public.order__refund_deducted_kobo(uuid) from public, anon, authenticated;
grant execute on function public.refunds__destination() to service_role;
grant execute on function public.refunds__deduction_kobo() to service_role;
grant execute on function public.refund__deduction_for(bigint, jsonb) to service_role;
grant execute on function public.order__refund_deducted_kobo(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 3. What is still refundable. A deduction consumed the customer's money, so
--    it comes off the refundable balance with the credits.
-- ---------------------------------------------------------------------------

create or replace function public.order__refundable_kobo(_order_id uuid)
returns bigint
language sql
stable security definer
set search_path to 'public'
as $$
  select greatest(0::bigint,
           public.order__paid_kobo(_order_id)
           - coalesce((select sum(t.amount_kobo)
                         from public.wallet_transactions t
                        where t.related_order_id = _order_id
                          and t.type = 'refund'
                          and t.status = 'completed'), 0)::bigint
           -- D1: and what Errand kept out of those refunds (0 on every order
           -- that exists today, so this subtracts nothing).
           - public.order__refund_deducted_kobo(_order_id));
$$;

-- ---------------------------------------------------------------------------
-- 4. The funnel. Every refund in the system lands here.
-- ---------------------------------------------------------------------------

create or replace function public.admin__refund_to_wallet(_order_id uuid, _amount_kobo bigint, _reason text, _extra jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare
  v_order      public.orders%rowtype;
  v_intent     public.payment_intents%rowtype;
  v_tx         public.wallet_transactions%rowtype;
  v_already    bigint;
  v_new_status public.payment_intent_status;
  v_key        text;
  v_take       bigint;
  v_earned     boolean;
  v_paid       bigint;
  -- D1 (owner answer F5).
  v_deduct     bigint;   -- kept out of THIS refund
  v_deducted   bigint;   -- kept out of the EARLIER refunds on this order
  v_credit     bigint;   -- what actually reaches the wallet
  v_dkey       text;
begin
  select * into v_order from public.orders where id = _order_id;
  if not found then raise exception 'order_not_found' using errcode = 'P0001'; end if;
  if _amount_kobo is null or _amount_kobo <= 0 then
    raise exception 'refund_amount_invalid' using errcode = 'P0001';
  end if;

  -- (order, reason-key). An explicit `idem_key` means "there is only ever one
  -- refund of this kind on this order" and is what the cancel and the vendor
  -- reject pass. Without one, the reason AND the amount make the key, so a
  -- double-tap is a no-op but two genuinely different partial refunds are not.
  v_key := 'refund:' || _order_id::text || ':' ||
           coalesce(nullif(trim(coalesce(_extra ->> 'idem_key', '')), ''),
                    left(md5(lower(coalesce(_reason, '')) || ':' || _amount_kobo::text), 16));

  -- D1. The fee or penalty comes off the refund before the wallet sees it. The
  -- amount asked for is what the customer's money is being spent on; the wallet
  -- credit is what is left of it. `refunds.deduction_kobo` is 0 today, so
  -- v_deduct is 0 and v_credit is _amount_kobo -- every existing amount stands.
  v_deduct := public.refund__deduction_for(_amount_kobo, coalesce(_extra, '{}'::jsonb));
  v_credit := _amount_kobo - v_deduct;
  v_dkey   := 'refund-deduction:' || v_key;

  -- The deduction has taken the whole refund. There is no wallet row to write
  -- (a wallet transaction of 0 kobo is forbidden by the table), so the ledger
  -- row carries the idempotency instead and the answer says plainly that
  -- nothing was credited. Only reachable once an admin sets a deduction bigger
  -- than a refund; unreachable at 0.
  if v_credit = 0 then
    if exists (select 1 from public.platform_ledger pl where pl.idempotency_key = v_dkey) then
      return jsonb_build_object('id', null, 'related_order_id', _order_id, 'amount_kobo', 0,
                                'gross_refund_kobo', _amount_kobo, 'deduction_kobo', v_deduct,
                                'credited_kobo', 0, 'destination', 'wallet', 'replayed', true);
    end if;

    v_paid := public.order__paid_kobo(_order_id);
    select coalesce(sum(amount_kobo), 0) into v_already
    from public.wallet_transactions
    where related_order_id = _order_id and type = 'refund' and status = 'completed';
    v_deducted := public.order__refund_deducted_kobo(_order_id);
    if v_already + v_deducted + _amount_kobo > v_paid then
      raise exception 'refund_exceeds_paid' using errcode = 'P0001',
        detail = format('paid %s kobo through Errand, already refunded %s, already kept %s, refundable %s, asked %s',
                        v_paid, v_already, v_deducted, greatest(v_paid - v_already - v_deducted, 0), _amount_kobo),
        hint = 'A refund can never be more than the customer paid through Errand (wallet or card). Goodwill for an order nobody paid for is a wallet adjustment, not a refund.';
    end if;

    perform public.record_platform_ledger(
      'refund_deduction', v_deduct, _order_id, v_order.customer_id, v_order.vendor_id,
      'Kept out of the refund on ' || v_order.ref, v_dkey);

    insert into public.order_events (order_id, type, actor_id, payload)
    values (_order_id, 'refunded', auth.uid(),
            jsonb_build_object('amount_kobo', 0, 'gross_refund_kobo', _amount_kobo,
                               'deduction_kobo', v_deduct, 'destination', 'wallet',
                               'reason', _reason, 'tx_id', null, 'ledger_row_written', false)
              || coalesce(_extra, '{}'::jsonb));

    return jsonb_build_object('id', null, 'related_order_id', _order_id, 'amount_kobo', 0,
                              'gross_refund_kobo', _amount_kobo, 'deduction_kobo', v_deduct,
                              'credited_kobo', 0, 'destination', 'wallet', 'replayed', false);
  end if;

  insert into public.wallet_transactions
    (wallet_id, type, direction, status, amount_kobo, balance_after, related_order_id,
     related_intent_id, note, actor_id, idempotency_key)
  select v_order.customer_id, 'refund', '+', 'completed', v_credit, 0, _order_id,
         (select pi.id from public.payment_intents pi
           where pi.order_id = _order_id
             and pi.status in ('captured', 'settled', 'partially_refunded', 'authorized')
           order by pi.created_at desc limit 1),
         _reason, auth.uid(), v_key
  on conflict (idempotency_key) do nothing
  returning * into v_tx;

  -- Already refunded under this key. Nothing above was written and nothing
  -- below runs; the caller gets the row that is already there, which is what
  -- "a repeat call is a no-op returning the same result" means.
  if v_tx.id is null then
    select * into v_tx from public.wallet_transactions where idempotency_key = v_key;
    return to_jsonb(v_tx);
  end if;

  select coalesce(sum(amount_kobo), 0) into v_already
  from public.wallet_transactions
  where related_order_id = _order_id and type = 'refund' and status = 'completed'
    and id <> v_tx.id;

  -- D1. What Errand has already kept out of this order's refunds, before this
  -- one. It spent the customer's money exactly as a credit did, so it counts
  -- against the cap below. Zero on every order until a deduction is set.
  v_deducted := public.order__refund_deducted_kobo(_order_id);

  -- R3 (fix-second). A refund is the customer's own money going back, so it can
  -- never be more than came in through Errand. Checked after the replay return
  -- above, so a repeat of a refund already given still answers with its row.
  -- Raising here rolls back the wallet row inserted a few lines up.
  v_paid := public.order__paid_kobo(_order_id);
  if v_already + v_deducted + _amount_kobo > v_paid then
    raise exception 'refund_exceeds_paid' using errcode = 'P0001',
      detail = format('paid %s kobo through Errand, already refunded %s, already kept %s, refundable %s, asked %s',
                      v_paid, v_already, v_deducted, greatest(v_paid - v_already - v_deducted, 0), _amount_kobo),
      hint = 'A refund can never be more than the customer paid through Errand (wallet or card). Goodwill for an order nobody paid for is a wallet adjustment, not a refund.';
  end if;

  -- D1. What Errand kept, as its own row, so the money is named rather than
  -- left to be inferred from a gap. Written before the `refund` expense row
  -- below so the two always appear together.
  if v_deduct > 0 then
    perform public.record_platform_ledger(
      'refund_deduction', v_deduct, _order_id, v_order.customer_id, v_order.vendor_id,
      'Kept out of the refund on ' || v_order.ref, v_dkey);
  end if;

  select * into v_intent from public.payment_intents where id = v_tx.related_intent_id;

  if v_intent.id is not null then
    v_new_status := case when v_already + v_deducted + _amount_kobo >= v_paid then 'refunded' else 'partially_refunded' end;
    update public.payment_intents
       set status = v_new_status, refunded_at = now()
     where id = v_intent.id;
    insert into public.payment_events (intent_id, type, from_status, to_status, raw_payload)
    values (v_intent.id, 'refund_issued', v_intent.status, v_new_status,
            jsonb_build_object('amount_kobo', v_credit, 'gross_refund_kobo', _amount_kobo,
                               'deduction_kobo', v_deduct, 'reason', _reason, 'actor_id', auth.uid()));
  end if;

  -- F4. The customer's wallet always goes up. Errand's take only goes down when
  -- there was a take: the three per-order positives are `vendor_commission`,
  -- `service_fee` and `runner_commission`, plus the `adjustment` delivery
  -- margin, and every one of them is written by `runner_confirm_delivery` at
  -- delivery and nowhere else. On a declined, auto-declined, cancelled or
  -- rejected order there is no margin to give back, and a negative row would
  -- invent an expense against revenue that was never recognised.
  --
  -- The status arm is not redundant: `platform__write` will not write a zero
  -- row, so a delivered order can legitimately have no ledger row at all (an
  -- exempt stall, no service fee, a rider on a plan with no commission). See
  -- the header.
  select coalesce(sum(pl.signed_kobo), 0) into v_take
  from public.platform_ledger pl
  where pl.related_order_id = _order_id and pl.signed_kobo > 0
    -- D1: the deduction row this very call just wrote is not evidence that
    -- Errand earned anything on the order.
    and pl.source <> 'refund_deduction';

  v_earned := (v_take > 0) or (v_order.status = 'delivered')
    -- Cancel-split build (20260917000012). After a cancel paid the stall or the
    -- rider their share, every kobo the customer paid is refunded, kept or
    -- theirs, so a further refund is Errand's own money even when Errand kept
    -- nothing, and gets its expense row. The cancel's own refund runs before its
    -- shares are written, so it is still the customer's money and writes none.
    or exists (select 1 from public.wallet_transactions ct
                where ct.related_order_id = _order_id
                  and ct.status = 'completed'
                  and ct.idempotency_key in ('cancel-vendor:' || _order_id::text,
                                             'cancel-runner:' || _order_id::text,
                                             -- admin-control K5, 20260918000013
                                             'cancel-errand-spend:' || _order_id::text));

  -- The expense row is the GROSS refund, not the credit. Together with the
  -- +deduction row above it nets to exactly what left Errand's margin, which is
  -- why `settle__components` still balances to the kobo.
  if v_earned then
    perform public.record_platform_ledger(
      'refund', -_amount_kobo, _order_id, v_order.customer_id, v_order.vendor_id,
      _reason, 'platform:refund:' || v_tx.id::text);
  end if;

  insert into public.order_events (order_id, type, actor_id, payload)
  values (_order_id, 'refunded', auth.uid(),
          jsonb_build_object('amount_kobo', v_credit, 'gross_refund_kobo', _amount_kobo,
                             'deduction_kobo', v_deduct, 'destination', 'wallet',
                             'reason', _reason, 'tx_id', v_tx.id,
                             'ledger_row_written', v_earned)
            || coalesce(_extra, '{}'::jsonb));

  return to_jsonb(v_tx)
      || jsonb_build_object('gross_refund_kobo', _amount_kobo, 'deduction_kobo', v_deduct,
                            'credited_kobo', v_credit, 'destination', 'wallet');
end;
$$;

comment on function public.admin__refund_to_wallet(uuid, bigint, text, jsonb) is
  'The one funnel every customer refund runs through. Credits the customer''s Errand wallet with the refund less refunds.deduction_kobo (0 today), records what was kept as a refund_deduction ledger row, and never lets the total of credits and deductions exceed what was paid. Pass {"deduct": false} on a path where the customer did nothing wrong.';

-- ---------------------------------------------------------------------------
-- 5. What Errand kept on a cancelled order. `cancellation_retained` is the
--    residue after everybody's share; a deduction is already named by its own
--    row, so it must not be counted a second time here.
-- ---------------------------------------------------------------------------

select pg_temp.oa_edit_fn('public.order__record_retained(uuid, timestamptz)'::regprocedure,
  array[E'  v_kept := v_paid - v_refunded - v_stall - v_rider - v_spend;\n'],
  array[E'  -- D1 (owner answer F5): and what was kept out of the refunds, which\n'
     || E'  -- already has its own refund_deduction rows on this order. Counting it here\n'
     || E'  -- too would show the same money twice and break the cancelled settlement\n'
     || E'  -- check. Zero until an admin sets refunds.deduction_kobo.\n'
     || E'  v_kept := v_paid - v_refunded - v_stall - v_rider - v_spend\n'
     || E'          - public.order__refund_deducted_kobo(_order_id);\n']);

-- ---------------------------------------------------------------------------
-- 6. The calculator. It still computes the same gross refund; it now also says
--    where that money is going and what Errand will keep of it (R3).
-- ---------------------------------------------------------------------------

select pg_temp.oa_edit_fn('public.order__cancel_split(uuid, text, integer, bigint)'::regprocedure,
  array[
    E'  select coalesce(sum(t.amount_kobo), 0) into v_already\n'
 || E'    from public.wallet_transactions t\n'
 || E'   where t.related_order_id = _order_id and t.type = ''refund'' and t.status = ''completed'';\n'
 || E'  v_avail := greatest(v_paid - v_already, 0);\n',
    E'    ''admin_refund_kobo'',      _min_refund_kobo,\n'
 || E'    ''refund_source'',          v_source\n'
 || E'  );\n'
  ],
  array[
    E'  select coalesce(sum(t.amount_kobo), 0) into v_already\n'
 || E'    from public.wallet_transactions t\n'
 || E'   where t.related_order_id = _order_id and t.type = ''refund'' and t.status = ''completed'';\n'
 || E'  -- D1: a refund Errand kept a fee out of spent the customer''s money too, so\n'
 || E'  -- it is already refunded for the purposes of what is left. 0 today.\n'
 || E'  v_already := v_already + public.order__refund_deducted_kobo(_order_id);\n'
 || E'  v_avail := greatest(v_paid - v_already, 0);\n',
    E'    ''admin_refund_kobo'',      _min_refund_kobo,\n'
 || E'    ''refund_source'',          v_source,\n'
 || E'    -- D1/R3: where this refund lands and what Errand keeps of it, so no\n'
 || E'    -- screen has to guess or compute. refund_kobo stays the GROSS figure\n'
 || E'    -- the split balances on; wallet_credit_kobo is what the customer sees.\n'
 || E'    ''destination'',            public.refunds__destination(),\n'
 || E'    ''deduction_kobo'',         public.refund__deduction_for(v_refund),\n'
 || E'    ''wallet_credit_kobo'',     v_refund - public.refund__deduction_for(v_refund)\n'
 || E'  );\n'
  ]);

-- ---------------------------------------------------------------------------
-- 7. The three previews (R3). The allowed shapes inherit the three new keys
--    from the split; the refusal shapes carry them as nulls so a reader never
--    has to ask which shape it is holding, and the one preview that does not
--    go through the split -- a delivered order under dispute -- fills them in.
-- ---------------------------------------------------------------------------

select pg_temp.oa_edit_fn('public.customer_cancel_preview(uuid)'::regprocedure,
  array[E'      ''vendor_kobo'', null, ''runner_kobo'', null, ''platform_kobo'', null);\n'],
  array[E'      ''vendor_kobo'', null, ''runner_kobo'', null, ''platform_kobo'', null,\n'
     || E'      -- D1/R3: the same keys the allowed shape carries.\n'
     || E'      ''destination'', null, ''deduction_kobo'', null, ''wallet_credit_kobo'', null);\n']);

select pg_temp.oa_edit_fn('public.admin_cancel_preview(uuid, integer)'::regprocedure,
  array[E'      ''errand_spend_kobo'', null, ''errand_spend_recorded_kobo'', null);\n'],
  array[E'      ''errand_spend_kobo'', null, ''errand_spend_recorded_kobo'', null,\n'
     || E'      -- D1/R3: the same keys the allowed shape carries.\n'
     || E'      ''destination'', null, ''deduction_kobo'', null, ''wallet_credit_kobo'', null);\n']);

select pg_temp.oa_edit_fn('public.admin_dispute_preview(uuid, bigint)'::regprocedure,
  array[
    E'      ''admin_refund_kobo'', null, ''refund_source'', null);\n',
    E'      ''admin_refund_kobo'', greatest(coalesce(_refund_kobo, 0), 0), ''refund_source'', ''admin'');\n'
  ],
  array[
    E'      ''admin_refund_kobo'', null, ''refund_source'', null,\n'
 || E'      -- D1/R3: the same keys the allowed shape carries.\n'
 || E'      ''destination'', null, ''deduction_kobo'', null, ''wallet_credit_kobo'', null);\n',
    E'      ''admin_refund_kobo'', greatest(coalesce(_refund_kobo, 0), 0), ''refund_source'', ''admin'',\n'
 || E'      -- D1/R3. This branch never reaches order__cancel_split, so it says it\n'
 || E'      -- itself: what the admin typed, less whatever Errand keeps of it.\n'
 || E'      ''destination'', public.refunds__destination(),\n'
 || E'      ''deduction_kobo'', public.refund__deduction_for(v_refund),\n'
 || E'      ''wallet_credit_kobo'', v_refund - public.refund__deduction_for(v_refund));\n'
  ]);

-- ---------------------------------------------------------------------------
-- 8. The cap in the admin's own refund RPC counts deductions too.
-- ---------------------------------------------------------------------------

select pg_temp.oa_edit_fn('public.admin_issue_refund(uuid, bigint, text)'::regprocedure,
  array[E'  if _amount_kobo + v_already > v_paid then\n'],
  array[E'  -- D1: what Errand kept out of earlier refunds spent the customer''s money\n'
     || E'  -- as surely as a credit did, so it counts against the cap. 0 today.\n'
     || E'  v_already := v_already + public.order__refund_deducted_kobo(_order_id);\n'
     || E'\n'
     || E'  if _amount_kobo + v_already > v_paid then\n']);

-- ---------------------------------------------------------------------------
-- 9. The three paths that must never charge the customer a penalty: the stall
--    rejected the order, declined it, or never answered at all.
-- ---------------------------------------------------------------------------

select pg_temp.oa_edit_fn('public.vendor_reject_order(uuid, text)'::regprocedure,
  array[E'      jsonb_build_object(''idem_key'', ''vendor_reject'', ''kind'', ''vendor_reject'',\n'],
  array[E'      -- D1: ''deduct'', false. The stall said no; the customer pays no penalty.\n'
     || E'      jsonb_build_object(''deduct'', false,\n'
     || E'                         ''idem_key'', ''vendor_reject'', ''kind'', ''vendor_reject'',\n']);

select pg_temp.oa_edit_fn('public.vendor_respond_to_order(uuid, text, text)'::regprocedure,
  array[E'        jsonb_build_object(''idem_key'', ''vendor_decline'', ''kind'', ''vendor_decline'', ''pct'', 100));\n'],
  array[E'        -- D1: ''deduct'', false. The stall declined; the customer pays no penalty.\n'
     || E'        jsonb_build_object(''deduct'', false,\n'
     || E'                           ''idem_key'', ''vendor_decline'', ''kind'', ''vendor_decline'', ''pct'', 100));\n']);

select pg_temp.oa_edit_fn('public.orders_auto_decline_stale()'::regprocedure,
  array[E'          jsonb_build_object(''idem_key'', ''auto_decline'', ''kind'', ''auto_decline'', ''pct'', 100));\n'],
  array[E'          -- D1: ''deduct'', false. The stall never answered; that is not the\n'
     || E'          -- customer''s doing, so nothing is kept out of their refund.\n'
     || E'          jsonb_build_object(''deduct'', false,\n'
     || E'                             ''idem_key'', ''auto_decline'', ''kind'', ''auto_decline'', ''pct'', 100));\n']);

-- ---------------------------------------------------------------------------
-- 10. Assert it, here, rather than trusting the file. Every existing order must
--     still balance and the deduction must still be zero.
-- ---------------------------------------------------------------------------

do $$
declare
  v_fail int := 0;
  v_seen int := 0;
begin
  if public.refunds__deduction_kobo() <> 0 then
    raise exception 'refunds.deduction_kobo did not ship at 0: %', public.refunds__deduction_kobo();
  end if;
  if public.refunds__destination() <> 'wallet' then
    raise exception 'refunds.destination did not ship at wallet: %', public.refunds__destination();
  end if;
  if public.refund__deduction_for(1000000) <> 0 then
    raise exception 'a refund of 10,000 naira would lose % kobo today', public.refund__deduction_for(1000000);
  end if;

  select count(*) into v_seen from public.platform_ledger where source = 'refund_deduction';
  if v_seen <> 0 then
    raise exception 'refund_deduction rows already exist (%), which cannot be true on the day the source was added', v_seen;
  end if;

  select count(*) into v_fail
    from public.orders o
   where o.status in ('delivered', 'cancelled_by_customer', 'cancelled_by_vendor',
                      'cancelled_by_admin', 'failed_no_runner')
     and public.order__refundable_kobo(o.id) is distinct from
         greatest(0::bigint, public.order__paid_kobo(o.id)
                  - coalesce((select sum(t.amount_kobo) from public.wallet_transactions t
                               where t.related_order_id = o.id and t.type = 'refund'
                                 and t.status = 'completed'), 0)::bigint);
  if v_fail <> 0 then
    raise exception 'order__refundable_kobo moved on % orders', v_fail;
  end if;

  raise notice 'R1: deduction 0, destination wallet, no refundable balance moved';
end;
$$;
