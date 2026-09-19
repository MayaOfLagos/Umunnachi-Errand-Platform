# Owner-answers build — findings

Anything true about the system that outlives this build. Newest first, one
heading per finding, with the `path:line` that proves it.

---

### [refunds] `cancellation_retained` is a residue, so anything else that keeps money must be subtracted from it — 2026-09-19

`order__record_retained` computes Errand's share of a cancelled order as what is
left over: `paid − refunded − stall − rider − rider's outlay`
(`supabase/migrations/20260916000013…:…`, now `…20260919000021:…` §5). It does
not add up what Errand earned; it takes what nobody else got.

That makes it silently self-correcting in a way that bites. Reduce the refund by
anything at all — a fee, a penalty, a fine — and the residue grows by exactly
that much, on its own, with no code change. Write a ledger row for the thing you
kept as well and the same money is on the books twice: once by name, once as the
residue. The cancelled settlement gate fails by exactly the amount, and
`customer_cancel_order`'s own `cancel_split_mismatch` fires before it.

**Anything future that keeps money out of a cancelled order's refund must be
subtracted inside `order__record_retained`.** `refunds.deduction_kobo` is the
first; a cancellation penalty, a restocking fee or a chargeback recovery would
all be the next. The pattern is one line and an argument in the comment.

### [refunds] A refund's ledger expense row is the GROSS refund, not what reached the customer — 2026-09-19

`admin__refund_to_wallet` books `record_platform_ledger('refund', -_amount_kobo, …)`
using the amount **asked for**, while the wallet gets that amount less
`refunds.deduction_kobo`, and the fee gets its own `+refund_deduction` row.

That looks wrong at a glance and is the only arrangement that balances:
`settle__components` counts the wallet refund as `refunded_kobo` and sums every
ledger row into `platform_take_kobo`, so `−gross + fee + (gross − fee) = 0` and a
delivered order's drift stays zero. Booking the expense at what actually left
would have been the obvious reading and wrong by exactly the fee, on every
delivered order that was ever partly refunded. `supabase/migrations/20260919000021_a_refund_is_errand_credit.sql`.

### [refunds] The service key cannot call an `admin_*` RPC, and that is load-bearing — 2026-09-19

Every `admin_*` function guards on `has_role(auth.uid(), 'admin')`, and
`auth.uid()` is null for the service role, so a service-key call is refused
`forbidden` — not granted. `settle__components` is the exception and grants it
explicitly by reading `auth.jwt() ->> 'role'`.

This is worth knowing in both directions. It means an ops script cannot drive
`admin_issue_refund` or `admin_refund_to_source` with the service key and has to
sign in as a real admin — and it means "nothing in the system may do this
automatically" is genuinely enforced, because every cron job, webhook and edge
function runs as that key. Proved over REST in
`scripts/qa/oa-refunds-refusals.mjs`.

### [refunds] `shot-w.mjs` defaults to the runner's storage state, `shot.mjs` to the admin's — 2026-09-19

`scripts/qa/shot-w.mjs:28` defaults `--state` to `.qa/runner-state.json`, while
`scripts/qa/shot.mjs:31` defaults to `.qa/state.json`. Screenshotting an admin
page at a set width therefore lands on `/login` unless you pass
`--state .qa/state.json`, and the shot is saved anyway with a redirected URL in
the success line — which is the only clue. Read the URL the tool prints, not
just the tick.

### [refunds] The admin settings tab lives in `?tab=`, not `?group=` — 2026-09-19

`apps/admin-web/src/app/(admin)/settings/page.tsx:43` reads `params.tab`. A
screenshot of one settings group is `?tab=<group>`; anything else silently
renders Pricing, which looks like the new group failing to register.
