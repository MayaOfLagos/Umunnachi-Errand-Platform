# Owner-answers build — findings

Anything true about the system that outlives this build. Newest first, one
heading per finding, with the `path:line` that proves it.

---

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
