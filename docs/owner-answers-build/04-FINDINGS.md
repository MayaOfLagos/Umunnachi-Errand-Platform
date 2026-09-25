# Owner-answers build — findings

Anything true about the system that outlives this build. Newest first, one
heading per finding, with the `path:line` that proves it.

---

## Empty strings for optional time and phone settings require draft bypass (apps, 2026-09-25)

`apps/admin-web/src/components/settings/draft.ts:79` and `key-meta.ts:42`. Setting draft validation
formerly failed empty strings on `time` and `phone` types (`validation_regex_time` and
`validation_phone`). When settings like `support.open`, `support.close` or `support.runner_phone`
are cleared to disable hours gating or fallback to default support phone, `emptyMeans(type)`
permits the empty string instead of rejecting with a validation error.

## Rider support calls are gated by operating hours when configured (apps, 2026-09-25)

`apps/runner-pwa/src/lib/settings.ts:88` and `apps/runner-pwa/src/app/(runner)/support/page.tsx:61`.
Setting `support.runner_phone` separates rider phone support from customer inquiries (`support.phone`).
When `support.open` and `support.close` are populated in `admin_settings`, the runner app evaluates
`isSupportCallOpen` against the platform timezone (`time.zone`). Outside open hours, the direct
`tel:` call button is hidden, displaying operating hours and messaging guidance, preventing missed calls
while keeping messaging channels accessible.

## Custom errands have no vendor pickup stall: handover copy must reflect rider handover (apps, 2026-09-25)

`apps/customer-pwa/src/app/(customer)/orders/[id]/page.tsx:290`. Order detail screens originally showed
"Pickup code" with instructions that "The stall checks this before handing over your items". For
`order.type === 'custom_errand'`, there is no stall involved — the customer hands items directly to
the rider or receives them from the rider. Branching on `order.type === 'custom_errand'` renders
"Handover code" and "Your rider checks this when handing over your items".

## Unpaid order timeout renders as clean expiration, not administrative cancellation (apps, 2026-09-25)

`apps/customer-pwa/src/lib/order-care.ts:365` and `apps/customer-pwa/src/lib/order-care.ts:415`. When
an order expires without payment, `orders_expire_unpaid` marks it `cancelled_by_admin` with
`cancel_reason = 'unpaid_expired'`. Because `cancelled_by_admin` previously rendered generic
"Cancelled by Errand", customers were left wondering why Errand cancelled their order. Special-casing
`unpaid_expired` renders "Payment timed out — payment was not completed in time and no money was charged."

## Customer tip sheet pre-selects default tip without disabling customer choice (apps, 2026-09-25)

`apps/customer-pwa/src/app/(customer)/orders/[id]/_components/rate-and-tip.tsx:45` and
`apps/customer-pwa/src/lib/orders.ts:107`. Setting `orders.tip_default_kobo` configures a platform-wide
initial tip amount. If `defaultKobo > 0`, the tip drawer opens with that preset chip pre-selected, while
preserving complete customer freedom to change, customize, or deselect the tip entirely.

---

## A stall's bank details were catalogue data (supervisor, 2026-09-19)

Closing one leak showed the next one. `20260919000033` replaced the table-level
`SELECT` on `public.vendors` with a column-by-column grant, which is the right
shape — but the list it was built from still included `bank_account_name`,
`bank_account_number` and `bank_name`. The row policy `vendors_public_read`
exposes every stall whose status is `open` or `closed` to anyone signed in, so
those three columns were readable, for every trading stall, by any customer.
`anon` was already excluded from them; `authenticated` was not.

Measured before writing the fix: no app selects those columns anywhere, all 12
stalls hold NULL in `bank_account_number`, and the vendor payouts screens read
`public.bank_accounts` and show `account_last4`. So the hole was closed while it
was still empty. `20260919000091` revokes the three columns from
`authenticated`, taking it from 30 readable columns to 27; `anon` stays at 24
and `service_role` keeps all 31, which is how payouts and the admin views
already read them.

**The general rule this leaves:** a column-by-column grant means a new column on
`public.vendors` reaches the apps only when granted by name — and a column
holding money, bank or contract detail should not be granted at all. That is
cheap to honour and invisible to forget, which is why the column now carries the
warning in its own `comment on`.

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

## A signed-in customer could read any stall's negotiated commission — 2026-09-19

`public.vendors` carried a **table-level** `SELECT` grant to `authenticated`, and
`commission_pct` is a column on it. So this returned 200, as a QA customer, on
this project:

```
GET /rest/v1/vendors?select=id,name,commission_pct
```

`anon` was never able to (it has no `SELECT` on the table at all), and
`customer_vendors` deliberately leaves the column out — "Deliberately NOT on this
view: `owner_id`, `commission_pct`, `phone`, `suspended_reason`"
(`supabase/migrations/20260912000002_catalogue_reads.sql:96`) — while the base
table handed it to anyone signed in who asked for it by name. Two of the twelve
stalls have a negotiated rate. In a village where the owners see each other at
market every four days, that is the worst row in the database to leak.

Closed in `20260919000033`. The lesson that outlives it: **a column-level REVOKE
does nothing while a table-level grant is held.** `revoke select (col) on t from
r` is accepted, changes nothing, and looks applied. The table grant has to go and
a column-by-column grant replace it, which is what that migration does — built
from `information_schema.columns` so it only has to be right about the one column
it withholds. The cost is stated in the migration and worth repeating here: **a
column added to `public.vendors` from now on is not readable by `authenticated`
until somebody grants it.**

## `vendor_has_feature` and `runner_has_feature` resolve the caller, not the id — 2026-09-19

Both take an id and then throw it at a resolver that answers "who is asking":
`vendor_has_feature` → `vendor__resolve`, which raises `forbidden` when
`auth.uid()` is null; `runner_has_feature` → `runner__whose`, which raises
`no_runner` or `forbidden` for a signed-in non-owner. They are the right
functions for an app asking about itself and the wrong ones for anything running
without a caller — cron, settlement, an Edge Function on the service role.

The id-taking twins `vendor__feature_on(v, key)` and `runner__feature_on(r, key)`
answer the same question from any context, and `scripts/qa/ac-p1-plans.test.sql`
already asserts the twins agree with the full entitlement maps for every stall,
every rider and every key. Dispatch uses the twins
(`dispatch__plan_boost` already did); anything caller-shaped uses the public pair.

## `payment_intents.updated_at` is trigger-maintained, so a test cannot age a row — 2026-09-19

`payment_intents_set_updated_at` rewrites `updated_at` on every UPDATE. That is
exactly why `orders_expire_unpaid` can trust the column as "when this payment
attempt was last touched" — and exactly why a test that tries to age a row by
setting the column silently gets `now()` back. `scripts/qa/oa-g1-unpaid-expiry.test.sql`
disables the trigger for that one statement and re-enables it.

## Two `supabase db query --linked` runs at once fight over the login role — 2026-09-19

With two agents on one project, a second `db query` while the first is
connecting fails with

```
LegacyDbConfigConnectTempRoleError: password authentication failed for user "cli_login_postgres"
```

The CLI creates a temporary login role with a fresh password per invocation, so
the second run rotates the password under the first. It is contention, not a
credentials problem, and it is fixed by retrying. Worth a retry loop in any
script that runs several queries back to back.

## `db push` does not put `extensions` on the search path — 2026-09-19

The migration dry-run harness does, which is how
`20260919000032_three_pricing_answers.sql` passed every dry run and then failed
on `db push` with `type "geography" does not exist` — on a `::regprocedure` cast
naming `quote_order_pricing(uuid, geography, …)`. A migration that names a
PostGIS type anywhere, including inside a function signature it is only casting,
needs `set local search_path = public, extensions;` at the top **and** is safer
written as `extensions.geography`.

## A SQL assertion that both calls a function and reads what it changed is unreliable — 2026-09-19

`select f() = 1 and (select status from t where …) = 'x'` can evaluate the
subquery before the function call; Postgres does not promise an order inside one
expression. Two assertions in this build passed for the wrong reason and one
failed for it. Call the function in its own statement, park the result, then
assert — `scripts/qa/oa-g1-unpaid-expiry.test.sql` does it with a one-row temp
table and says why.

## `LIKE '%_word%'` is not "word with something before it" — 2026-09-19

`_` is a single-character wildcard in LIKE, so `d not like '%_vendor_id%'` is
false for any text containing `vendor_id` at all. An "extract and assert" check
written that way reports a failure that is not there — or, worse the other way
round, a pass. Use `position(… in …)` when the needle contains `_` or `%`.

## No order on the platform is a surge trip, so surge access cannot fire yet — 2026-09-19

`pricing.surge_zones` is `{}` and every key of `pricing.market_day_multipliers`
is 1.0, so `dispatch__is_surge_trip` is false for every order that exists.
Runner Pro's `surge_access` now has a reader and a defined effect (G3), and the
effect cannot happen until an admin sets a surge zone or a market-day multiplier
above 1.0 — setting `dispatch.surge_head_start_seconds` alone does nothing.
`runner_surge_access()` returns `surge_configured` so a rider's plan screen can
say that rather than letting them find out by waiting.

## The errand budget ceiling is already an admin setting, and nothing here touches it — 2026-09-19

Checked because the owner settled it mid-build. `errands.min_budget_kobo` (₦100)
and `errands.max_budget_kobo` (₦50,000) are `admin_settings` rows with editors on
the Pricing tab. Nothing in G5–G8 reads or hard-codes a budget limit:
`quote_order_pricing` does not price errand budgets, and `pricing__min_order` is
about baskets, not budgets.

## Two `migration-dry-run.mjs` runs at once clobber each other — 2026-09-19

The harness writes the combined SQL to one fixed path, `.qa/migration-dry-run.sql`,
then executes it. Two runs in parallel means one overwrites the other's file
between write and execute, and you get the wrong test's assertions printed under
the right test's heading — which looks like a passing gate. Run them one at a
time, or give the harness a per-run filename.
