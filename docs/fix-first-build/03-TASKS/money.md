# Money — F4, F5, F6, F7, F10, Q20

You own every function in this build that moves money or decides whether a stall
may take money in. The settlement invariant is your gate: if a change makes
`order_settlement_check` fail, the change is wrong.

## Order

1. **F4** (`20260915000020`). First, because F5 must not add the assertion to
   paths whose give-back rule is still changing. Do the path search in the
   contract's correction before writing the function; if a refund-then-deliver
   path exists, `settle__deferred_refunds` is part of F4.
2. **F5**, including the `dispute_never_settled` refusal.
3. **F7 + F10** — both edit `vendor_respond_to_order` / `orders_auto_decline_stale`
   after F5 has; keep the per-order sub-block F5 added.
4. **F6** — can be written in parallel with 2–3, but push it after them. It is
   the largest item and the one where a test run as the wrong actor passes while
   the bug is live.
5. **Q20** — `settle__referral`, never raising.

## Proofs you owe

- F4: the backfill's notice (count and kobo), the revenue view's total before and
  after, and the rolled-back sanity loop's output. A cancel of a paid order after
  the migration writes a wallet refund row and **no** ledger row; a refund on a
  delivered order still writes one.
- F4 correction: either the refund-then-deliver proof, or the status guards that
  make it impossible.
- F5: `vendor_respond_to_order('decline')` twice with the same free-text reason
  on two different orders refunds both (the old derived key would have collided
  only on identical amounts; show the explicit key). An `orders_auto_decline_stale`
  run where one order is forced to fail still declines the others (rolled back).
  `admin_resolve_dispute(delivered)` on a never-settled disputed order raises
  `dispute_never_settled`; on a settled one it still works.
- F6: a delivery settled **as the runner** through REST for a `pro` stall charges
  5%; for Eke Market Fresh charges 0 and balances; the `delivered` event payload
  carries `fee_pct` and `fee_source`. Run it twice; the second run changes nothing.
  Paste the ledger rows.
- F7: as the owner of a stall with KYC not approved (create one, or use Nkwo Farm
  Produce's owner if a login exists), `vendor_respond_to_order('accept')` raises the
  feature lock; `decline` still works.
- F10: the owner notification and the customer notification text for an
  unverified stall's auto-decline, from `notification_log`.
- Q20: with the cap set low in a rolled-back transaction, a qualifying first order
  marks the referral `ineligible` with `over_cap` and the delivery still settles.
- `settlement-still-balances.sql`: zero failures.
- `loop-end-to-end.mjs` and `care-check.mjs`: pass, with any expectation you had to
  change listed.

## Gates

Everything in `00-BRIEF.md` "Definition of done", plus
`pnpm --filter vendor-pwa typecheck` and `pnpm --filter admin-web typecheck`.
