# DB agent — migrations and RPCs

You own `supabase/migrations/20260915000NNN_*.sql`, `packages/db-types`
after `pnpm db:types`, and `scripts/qa/care-check.mjs`. Nothing in any
`apps/`.

## Deliver, in this order, one migration each (or fewer if they belong together)

1. **The refund seam** — `01-CONTRACT.md` §1. Read `admin__refund_to_wallet`
   as it is, then extend it. Prove: a refund on an order writes one wallet
   row, one ledger row (source `refund`, negative), one `refunded` event, and
   a second identical call writes nothing.
2. **`customer_cancel_order`** — §2. Read `admin_cancel_order` first and
   reuse its rider-release and offer-expiry logic verbatim. Prove, as a real
   customer through the REST API: an unpaid order cancels with no money
   moved; a paid `placed` order cancels with the policy's refund in the
   wallet and the ledger; a `picked_up` order is refused with
   `order_not_cancellable`; another customer's order is refused with
   `not_your_order`.
3. **`vendor_reject_order`** — §3. Prove as the vendor's owner JWT: a paid
   order is rejected with a 100% refund; an order at `picked_up` is refused;
   a stranger is refused.
4. **`customer_dispute_order`** and the storage policy — §4. Prove: a
   delivered order within the window becomes `disputed` and appears in
   `admin_orders` filtered by status; one 49 hours old is refused
   `dispute_window_closed` (set `disputes.window_hours` to 1 for the test and
   put it back); a second dispute is `already_disputed`; the storage policy
   lets the order's customer upload to `disputes/<order_id>/x.jpg` and
   refuses another customer.
5. **Referral issuance** — §5a. The trigger, then the backfill. Prove: every
   customer now has exactly one code (`select count(*) ... where not exists`
   is zero); a customer created through the real signup path (the login
   script's admin mint counts, or a fresh OTP user) has a code immediately;
   vendors and riders have none.
6. **`customer_apply_referral_code`** — §5b. Prove each refusal as a real
   customer, and a success that shows the pending row.
7. **`settle__referral`** — §5c, inserted into `runner_confirm_delivery` by
   extraction. Prove with the loop script extended: a customer who applied a
   code places and receives a qualifying first order; both wallets credited;
   the referral `credited`; `order_settlement_check` passes on that order.
   Then a second order for the same invitee credits nothing.
8. **`disputes.window_hours`** setting, and the `cancellation.refund_pct`
   audit — §6.

## The proof script

`scripts/qa/care-check.mjs`, in the style of `loop-end-to-end.mjs`: reads
`.env.local`, acts as real users through the REST API, prints one line per
check with ✓/✗, exits non-zero on any ✗. Every proof above is a check in it.
The supervisor runs it after every merge for the rest of the project, so it
must clean up after itself or use its own orders.

## Gates

- `supabase migration list --linked` shows every migration you applied, and
  every one is committed on `care/db`.
- `node scripts/qa/prepush-migration-guard.mjs` clean.
- `node scripts/qa/care-check.mjs` all ✓.
- `node scripts/qa/loop-end-to-end.mjs` still passes.
- `pnpm typecheck` clean after `pnpm db:types` (the generated types are in
  your commit).
- `04-FINDINGS.md` has your entries; `01-CONTRACT.md` is untouched (requests
  go to `05-REQUESTS.md`).
