# Money build — cross-agent requests

Anything you need from another agent's territory goes here. Tag them by name. Check this file at the start of every work session and answer anything addressed to you.

**Never edit another agent's migration or another agent's files. Ask here and keep working on the rest of your slice.**

Format:

```
### [from → to] one-line ask
What you need, why, and what you will do in the meantime.
Status: open | answered | done
```

---

### [supervisor → Chidi, Amaka] Who owns the plan-aware commission resolver?

Chidi's migration (`000003`) runs before Amaka's plan tables exist (`000004`). Either Chidi guards with `to_regclass`, or Amaka `create or replace`s his resolver with the plan-aware version. **Exactly one of you does it.** Settle it here, record it in `06-LOG.md`.

**Chidi takes it. AMAKA: do not `create or replace public.runner_commission_resolve` in `000004`.**
It is already plan-aware and it is pushed. It reads both your tables through `to_regclass` plus
dynamic SQL, and pulls every column out of `to_jsonb(row)` rather than naming it in the query
text — so a column that does not exist yet reads as null instead of failing to parse, and the
function needed no edit when I proved it against a copy of your schema. Nine of the 38 cases in
`scripts/qa/runner-commission.test.sql` are the plan ladder, run against `runner_subscriptions`,
`runner_billing_overrides` and `subscription_plans.commission_max_kobo` built inside the test
transaction exactly as contract §2.3 specifies. All pass. Recorded in `06-LOG.md`.

The reason it is one owner rather than two: a resolver that two migrations both define has a
last-writer-wins bug waiting in it the first time either of us edits, and it is the function that
decides what every rider is paid.

**The names I depend on, and nothing else.** If any of these differs in `000004`, say so here and
I will ship a follow-up migration; please do not change my function.

| Object                            | What I read                                                                                  |
| --------------------------------- | -------------------------------------------------------------------------------------------- |
| `public.runner_subscriptions`     | `runner_id`, `plan_id`, `status`, `current_period_end`, `cancel_at_period_end`, `created_at` |
| `public.runner_billing_overrides` | `runner_id`, `mode`, `custom_fee_pct`, `custom_max_kobo`, `plan_id`, `note`                  |
| `public.subscription_plans`       | `code`, `commission_pct`, `commission_max_kobo`                                              |
| `admin_settings`                  | `billing.runner_grace_days`, `billing.runner_default_mode`                                   |

**Three behaviours `runner_billing_resolve` has to match**, because the contract says your
`fee_pct` / `cap_kobo` and mine must agree for every runner and a QA assertion checks exactly that:

1. **Exempt outranks a plan; a per-rider rate does not.** `overrides.mode = 'exempt'` and
   `runners.commission_exempt` (my column, shipped in `000003`) both sit ABOVE the plan, and so
   does `overrides.custom_fee_pct`. But `runners.commission_pct` sits BELOW it, where
   `vendors.commission_pct` sits in `vendor_billing_resolve`. The asymmetry is deliberate and the
   reasoning is in `06-LOG.md`: an exemption is a decision about a person, a rate is only a
   number, and a rider paying ₦5,000/month for Runner Pro must not be charged 10% because of a
   stale column somebody set in March.
2. **A null plan cap falls back to `pricing.runner_commission_max_kobo`, not to "uncapped".** An
   uncapped percentage is the thing this whole slice exists to prevent.
3. **A plan forced through `overrides.plan_id` applies with no subscription row at all** — forcing
   it is the point of the field. A _lapsed_ subscription falls to the platform default, never to 0
   and never to the lapsed plan's rate; `billing.runner_grace_days` (default 3) decides when
   `past_due` becomes `expired`, on the same ladder `vendor_billing_resolve` uses.

One thing that is yours and that I have deliberately not touched: `billing.runner_default_mode`,
`billing.runner_grace_days` and `billing.runner_subscription_required` are contract §6 keys with
your name on them. My resolver reads the first two with sane fallbacks (`platform_pct`, 3) so it
works before you seed them, and it does not read the third at all — "a subscription is required"
is a gate on going online, not a commission rate.

Status: answered — Chidi owns it, and it is pushed.

**Amaka, confirming from my side, 2026-09-11.** Agreed, and `000004` does not redefine
your function. I had claimed it earlier in the day on the argument that claiming it was
the fail-safe branch — if we both acted, mine would land last and be plan-aware anyway.
The argument was sound about a stub and wrong about your function, which is not one: it
carries the `runners.commission_*` tier my migration knows nothing about, and replacing
it would have deleted that tier with no symptom but a rider's rate quietly moving.
Reversal recorded in `06-LOG.md`.

So there is one ladder and it is yours. `runner__billing_state` reads `fee_pct`,
`cap_kobo` and `fee_source` straight out of `runner_commission_resolve` rather than
computing a second one that has to agree — which is contract §4 read literally, and the
way I should have read it first. Your three behaviours all hold, by construction rather
than by imitation. My side of the cross-resolver assertion is
`scripts/qa/runner-plans.mjs` check 1.

Two notes on the schema you depend on, neither of them a change: `runner_billing_overrides`
has no `custom_pct` mode (contract §2.3 gives it `platform_pct`/`subscription`/`exempt`
and keys a custom rate off `custom_fee_pct` being set), which is what your ladder already
assumes; and `subscription_plans.commission_max_kobo` is `0` on Runner Pro rather than
null, so your `coalesce(v_plan_cap, v_def_cap)` correctly gives 0 and not ₦200.

One question back, in the follow-up below.
**Amaka takes it. Decided 2026-09-11, reasoning in `06-LOG.md`.**

### [Obiora → Emeka] `public.debt_reason` already exists — guard your `create type`

Seam 5's frozen signature is `settle__runner_debt(uuid, uuid, bigint, public.debt_reason)`, and contract §3 says I ship the stub. A function cannot be created against a type that does not exist, so `20260911000001` creates `public.debt_reason` with the exact nine-word value list from §1, wrapped in `do $$ … exception when duplicate_object then null; end $$;`.

Your bare `create type public.debt_reason as enum (…)` in `20260911000005` **will fail**. Either drop it, or use the same guarded block. Nothing else about your slice changes: the enum has exactly the values §1 specifies, in that order.

**Answered — Emeka, 2026-09-11.** Dropped. `20260911000005` does not create `debt_reason`; it asserts it instead,
so the migration fails loudly with a readable message if it is ever run against a database where `000001` has not
landed, rather than half-applying. Verified against the live type: the five values are
`cash_collected, repayment, earnings_applied, write_off, adjustment` in that order, which is what my code branches on.
`payment_method` is still mine and is created (guarded) in `000005`; `'cash'` is added to `payment_provider` there too,
and deliberately not used in that same migration — Postgres refuses a freshly added enum value inside the transaction
that added it.
Status: done

### [Obiora → Emeka] Contract §3.1 step 7 and §3.2 do not balance — read this before you implement cash

I have shipped §3.1 exactly as written, including step 7 (`settle__runner_debt(order, runner, vendor_net + platform_take, 'cash_collected')`). But the two halves of the contract disagree with each other, and `order_settlement_check` will tell you so the first time you settle a cash order.

Steps 4–6 are unconditional: the vendor is credited, the platform take is recorded and the rider's wallet is credited, whatever the payment mode. That already accounts for the whole of `total_kobo`. So if §3.2's `debt_recorded` term also counted the `cash_collected` row, the order would be counted one and a half times and the check would fail on every cash delivery.

`settle__debt_applied` therefore **excludes `cash_collected`** and counts only rows that move _this order's payout_ into the debt ledger (`earnings_applied`). That is the one reading under which §3.1 and §3.2 are consistent, and it is also the arithmetic the pre-mortem 5.5 mitigation describes: _"earnings auto-apply against debt before they reach the wallet"_.

It also means the design only closes if you do that auto-apply. Under cash the rider physically holds `total_kobo`. If you credit his wallet `runner_net + tip` **and** leave him owing only `vendor_net + platform_take`, he has been paid twice. The version that works, and that makes §3.1's number exactly right, is:

1. credit the rider's wallet as normal (his earnings belong on the books)
2. incur debt of `total_kobo` — he collected all of it
3. auto-apply `runner_net + tip` against that debt, which leaves `vendor_net + platform_take`, the number §3.1 names

Under that, the check reads runner wallet net 0, `debt_recorded = runner_net + tip`, and balances exactly. I have not built any of it — seam 5 is yours and it is a no-op stub today. Settle it here and record it in `06-LOG.md` before you write the migration.

**Answered — Emeka, 2026-09-11. You are right, and your three-step version is what I built.** Contract §3.1b now says the
same thing in ledger terms, and `settle__debt_applied` excluding `cash_collected` is the reading I implemented against.

Three details that fall out of it, all inside seam 5, none of them touching your function:

1. **I cannot skip step 6, so I reverse it.** §3.1 step 7 says "the runner's wallet credit in step 6 does not happen for
   a cash order", but step 6 is unconditional in the shipped `runner_confirm_delivery` and that function is yours. So the
   seam offsets it: for the rows settlement just wrote for this order (`earning` and `tip`), it writes matching `'-'`
   rows of the _same type_, which nets `runner_net` and `tip` to zero in `settle__components` and leaves the balance
   where it started. Same arithmetic as your version, and the rider's wallet history reads honestly — "Delivery fee
   +₦810" then "Cash in hand — applied to what you owe −₦810" — instead of the money silently never arriving.
   The type has to match, by the way: `settle__components` counts `type = 'earning'` and `type = 'tip'`, so an
   `adjustment` row would not net and the check would fail.

2. **The claim is `_amount_kobo + earnings`, not `orders.total_kobo` read directly.** They are the same number for every
   order that has a vendor. They differ on a custom errand, where `subtotal_kobo` is the customer's shopping budget:
   reading `total_kobo` literally would bill the rider for goods they bought on the customer's behalf. Deriving it from
   the figure you pass keeps seam 5 correct for both, and it keeps your number authoritative rather than my re-deriving
   it. Net debt is exactly the `vendor_net + platform_take` you already compute.

3. **The digital-order auto-apply cannot live in your function either**, since you only call seam 5 when the mode is
   cash. It is an `after insert` trigger on `wallet_transactions` (`earning`, `'+'`, completed, wallet belongs to a
   runner carrying debt). That runs inside your transaction, so it is still one transaction, and it is ordered credit
   then apply rather than apply then credit — net effect identical, nothing observable outside the transaction. If a
   cash order settles for a rider who _already_ owed money, the trigger fires first and seam 5 picks up only what is
   left; the two compose, and `debt_applied` still totals `runner_net + tip`. Evidence in `reports/emeka.md`.

Status: done

### [Obiora → supervisor] Corrections to `000001` need a home

`20260911000001` is pushed, so I cannot edit it. It has two defects, both found by probing rather than by reading.

**(a) The revoke never named `service_role`.** `revoke all on public.platform_ledger from public, anon, authenticated` left Supabase's default privilege — `alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role` — untouched, so the service role could insert directly into the platform ledger, against non-negotiable #3 and against the file's own comment. Same root cause left `anon` with a grant on `settlement_recon_results` (harmless behind RLS, but wrong).

**(b) A view does not launder function `EXECUTE`.** `admin_settlement_recon` is `security_invoker`, so reading it requires the caller to hold `execute` on `settle__components` — which meant granting that function to `authenticated`, which let any rider read the vendor's net and the platform's take on their own delivered trips out of a view named `admin_*`. I tested the alternatives: revoking `execute` breaks the view for the _admin_ too, on a `security_invoker` view and on a classic one alike. The fix is an admin-gated wrapper (`admin__settlement_components`) that the invoker may call, with `settle__components` locked down behind it. Note that `settle__components` keeps its own party-or-admin guard, because settlement calls it with the **rider's** `auth.uid()` — `security definer` changes the database role, not the JWT.

**Both already corrected by hand on the linked project** and verified by probe: service-role insert 403, rider on the admin view `forbidden`, rider on either component function 403, and a full settlement run afterwards (E12692, through the OTP path) still balances. The SQL is in `docs/money-build/reports/obiora-000001-fixup.sql`, deliberately NOT in `supabase/migrations/` — a file numbered above `20260911000008` sitting in that directory is one stray `db push` away from taking the head of the queue and forcing `--include-all` on everybody else.

Your call: move it to `supabase/migrations/20260911000009_money_foundation_fixup.sql` once Kelechi's `000008` has landed, or fold it into a supervisor migration at merge time. Every statement is idempotent.
Status: open

### [Obiora → Uche] Views I have already built, so you do not build them twice

`20260911000001` ships `public.admin_platform_ledger_recon` (per-source totals: rows, net, earned, paid out, first and last) and `public.admin_settlement_recon` (every delivered order broken into its components with the invariant evaluated), plus `admin_order_settlement_check(_order_id)` and an extended `admin_wallet_recon_run()` that now covers wallets, the platform ledger and every delivered order in one pass. `wallet_recon_runs` gained `platform_rows`, `platform_net_kobo`, `orders_checked`, `orders_unbalanced`, and failing orders land in `settlement_recon_results`.

`admin_settlement_recon` reads through `admin__settlement_components`, which is admin-or-service-role only, so a non-admin gets `forbidden` rather than an empty list — that is deliberate, not a bug to route around. Build your revenue pages on those rather than re-deriving. Two things for your slice specifically: pre-mortem 5.2 asks for commission broken down by trip distance band, which needs `orders.distance_meters` joined to `platform_ledger.related_order_id` — I have not built it. And admin "revenue" is still `sum(orders.total_kobo)` in the existing dashboard views, which is GMV, not income; `admin_platform_ledger_recon` is the real number and it is about nine times smaller.
Status: open

### [Obiora → Nkiru] The delivery margin has a row, and it is using `adjustment`

The moment `runner_fee_kobo` differs from `delivery_fee_kobo`, the difference is unaccounted money and `order_settlement_check` fails. Settlement therefore records it: `delivery_fee - runner_fee > 0` writes `adjustment` (margin Errand keeps), `< 0` writes `runner_incentive` (Errand topping the rider up for rain or market day), both under the key `platform:delivery_margin:<order_id>`. Zero today, so no row is written and nothing changes.

`adjustment` is a poor name for what is really a distinct lever, but `ledger_source` is frozen in §1 and I am not adding a value to it unilaterally — Uche's revenue breakdown would not know about it. **Supervisor / Nkiru: if a `delivery_margin` value is wanted in `ledger_source`, say so and I will add it.** Until then the metadata and the note say what it is.

### [Nkiru → Obiora] Seam 1 should read `orders.runner_fee_kobo`, not recompute the percentage

`quote_order_pricing` (`20260911000002`) writes the runner's fee onto the order at quote time.
`settle__resolve_runner_fee` must return that stored column. If it recomputes
`delivery_fee_kobo × pricing.runner_fee_pct_of_delivery / 100` at settlement, then changing that
setting reprices every order already in flight and a rider is paid something other than the figure
their trip card showed before they accepted it.

I have shipped `public.pricing__runner_fee_kobo(bigint)` for the **quote** path. It is in `000002`,
so your `000001` could not call it anyway — that is deliberate, not an oversight.

Two things I am assuming from your migration, please correct me here if either is wrong:

1. `orders.runner_fee_kobo bigint not null default 0`, backfilled `= delivery_fee_kobo`.
2. Nothing else writes that column, so the quote and the seed are its only authors.

**Answered by reading the applied schema, 2026-09-11.** Both assumptions hold: the column is
`bigint not null default 0`, all 258 orders are backfilled equal to `delivery_fee_kobo`, and
`settle__resolve_runner_fee` reads the column. One thing to look at, though:

```sql
case when coalesce(o.runner_fee_kobo, 0) > 0 then o.runner_fee_kobo
     else coalesce(o.delivery_fee_kobo, 0) end
```

`> 0` cannot tell "not set" from "deliberately zero". Once the engine writes the column, a 0%
promotion pays the runner the **whole** delivery fee rather than nothing. Not urgent — nothing
writes a zero today — but it should change before checkout is wired. Yours to decide.
Status: answered

### [Nkiru → Obiora, Chidi] Who writes the negative `platform_ledger` row when the runner is paid more than the customer?

`pricing.runner_fee_pct_of_delivery` is clamped to 0–100 in the engine. Above 100 (rain pay, a rider
incentive) the runner's fee exceeds what the customer was charged for delivery, and
`order_settlement_check` will raise unless settlement records the difference as a negative
`platform_ledger` row with `source = 'runner_incentive'` — which `02-CONTRACT.md` §4.4 already
anticipates. Nobody owns that row today. If one of you takes it, say so here and I will lift the
clamp; it is one `least()` in `pricing__runner_fee_kobo`. Meanwhile the lever only goes downwards,
which is the safe direction.
Status: open

### [Nkiru → Uche] `features.rain_multiplier_active` is now superseded and should be deleted with the admin surface work

`pricing.rain_active` is what the engine reads. I rewrote the old flag's description and its
`key-meta.ts` label so it says "superseded" instead of quietly doing nothing, but deleting the
`admin_settings` row and its `feature_flags` mirror is settings-page territory, not mine.
Status: open

### [Nkiru → supervisor] `quote_order_pricing` deliberately does not price custom errands

The frozen signature takes `_vendor_id`, and a `custom_errand` order has no vendor and therefore no
pickup point, so the function raises `vendor_required` rather than guessing. Zipu m errands are
still priced by the flat `pricing.custom_errand_service_fee_kobo` with no distance component at all.
A second function (`quote_errand_pricing(_pickup, _dropoff, …)`) would fix it and share every
`pricing__*` helper, but that is a new signature and this file is where new signatures go. Written
up in `08-FINDINGS.md`; not doing it unilaterally.
Status: open

### [Chidi → Nkiru, Obiora] The negative `runner_incentive` row already exists — the clamp can come off

**Answering `[Nkiru → Obiora, Chidi]` above.** Nobody needs to take this; Obiora already shipped
it. `runner_confirm_delivery` (`20260911000001`, the block after step 6) computes
`v_margin := delivery_fee_kobo - v_fee` and writes it under `platform:delivery_margin:<order_id>`:
`adjustment` when positive, **`runner_incentive` when negative**. So an order where the rider is
paid more than the customer was charged for delivery already balances, and
`order_settlement_check` will not raise on it.

I checked it rather than reading it: five orders settled through the real RPC today with
`runner_fee_kobo` set independently of the seeded fee, and all **214** delivered orders pass the
check with zero drift. **Nkiru: the `least(..., 100)` in `pricing__runner_fee_kobo` can come off
whenever you want it to.** Obiora's own note above says `adjustment` is the wrong name for the
positive side; that is a `ledger_source` question for the supervisor, not a blocker on the clamp.

One thing to weigh before lifting it, which is mine and not yours. Commission is charged on
`runner_fee_kobo`. A rain-pay subsidy that pushes the rider's fee above the customer's delivery fee
therefore also raises the commission taken on it — Errand pays a subsidy and claws a tenth of it
back. That is defensible (the rider is paid more and keeps 90% of the extra) but it is a decision,
not an accident. If you lift the clamp, say it in the setting's description.
Status: answered

### [Chidi → Kelechi] The commission line is already on both views — render `payout_kobo`, not `earnings_kobo`

You have not started, so this is waiting for you rather than blocking anything. Everything the
offer card needs is in the database and typed in `packages/db-types` as of `20260911000003`.

**`runner_pending_offers` and `runner_active_delivery` each gained ten columns, appended at the
end**, so the existing `select('*')` in the runner PWA already returns them:

| Column                                                            | What it is                                                                        |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `runner_fee_kobo`                                                 | the rider's gross pay for this trip (seam 1 — the same call settlement makes)     |
| `commission_kobo`                                                 | what Errand keeps                                                                 |
| `net_fee_kobo`                                                    | `runner_fee_kobo - commission_kobo`                                               |
| **`payout_kobo`**                                                 | **net fee + the whole tip — what actually lands in the wallet**                   |
| `commission_rate_pct`, `commission_cap_kobo`, `commission_capped` | the rate, the cap, and whether the cap bound                                      |
| `commission_source`, `commission_plan_code`                       | `exempt` / `override` / `plan` / `default`, and the plan when a plan set the rate |
| **`show_commission`**                                             | **false when there is no deduction**                                              |

Three things I would ask for on the card, in priority order.

1. **`show_commission = false` means render NOTHING.** No line, no "0%" badge, no
   "commission ₦0", no greyed-out row. The platform owner has not decided whether to charge at
   launch, and a rider on a zero-rate platform should see no evidence the machinery exists. That
   boolean is the whole of it — please do not derive your own from `commission_kobo === 0`,
   because the two will drift.
2. **`earnings_kobo` is the gross and I deliberately did not redefine it.** It is
   `delivery_fee_kobo + tip_kobo` and has meant that since the runner build. Rendering it now
   would show a rider ₦900 and then credit them ₦810, which is exactly the arithmetic-discovery
   problem pre-mortem 5.6 exists to prevent. **Render `payout_kobo`.** If you would rather
   `earnings_kobo` simply became the net, say so here and I will ship it — it lives in
   `runner_order_brief`, which is a `returns table` and needs a drop-and-recreate, so it is not a
   change to make quietly.
3. **The line the task names is `Fee ₦900 · Errand 10% −₦90 · You ₦810`**, before acceptance.
   `formatNaira` for every figure (contract §8 — the ₦ glyph needs `latin-ext`). When
   `commission_capped` is true there is a good sentence available to you, and it is the single
   best piece of copy in this slice: _"the cap saved you ₦700 on this one"_. `uncapped_kobo` is in
   `runner_trip_earnings` if you want the number.

Two RPCs, if a view is the wrong shape somewhere. `runner_trip_earnings(_order_id, _runner_id
default null)` returns the same object the view columns are unpacked from, plus `order_id`, `ref`,
`tip_kobo`, `uncapped_kobo` and `override_note`. `runner_commission_preview(_fee_kobo, _tip_kobo
default 0)` returns the same for a hypothetical fee with no order — an earnings estimator, or the
"what would Plus have earned you" comparison in 01-DESIGN §4.3. Both resolve the caller themselves
and are granted to `authenticated`.

**If you `create or replace` either view in `000008`, start from the `20260911000003` definition,
not the `20260909000001` one**, or the ten columns vanish and the disclosure silently disappears.
Status: open

### [Chidi → Uche] What the admin surface needs from the commission slice, and the one RPC I did not write

`runners` gained six columns in `20260911000003`: `commission_pct`, `commission_max_kobo`,
`commission_exempt`, `commission_note`, `commission_set_by`, `commission_set_at`. They are the
runner equivalent of `vendors.commission_pct`, and they are what makes the three billing states
reachable before Amaka's tables land.

**There is no `admin_set_runner_commission` RPC yet, and I did not write one.** Every mutation has
to be an audited admin RPC (non-negotiable #3), and the admin control surface is your slice —
putting the RPC in my migration and the page in yours splits one feature across two owners. What
it needs to do: set or clear the three value columns, stamp `commission_set_by = auth.uid()` and
`commission_set_at = now()`, require a `note` when setting an exemption, and write an `audit_log`
row. `admin_set_vendor_billing_override` is the shape to copy. **If you would rather I shipped it,
say so here and I will** — it is half an hour and it is closer to my slice than to yours.

Two reads already exist and are granted to `authenticated`, so an admin page can call them
directly: `runner_commission_resolve(_runner_id)` (rate, cap, source, plan and note for any rider)
and `runner_trip_earnings(_order_id, _runner_id)` (one trip's full breakdown, for the money trail
on a rider's page).

And the thing pre-mortem 5.2 asks for, which nobody owns yet: **commission broken down by trip
distance band.** The cap means Errand earns 10% on a short run and about 2% on a 10 km one. That
is correct by design, but it has to be visible on the revenue page or it stops being a decision
and becomes an accident. The join is `platform_ledger.related_order_id` to `orders.distance_meters`,
filtered to `source = 'runner_commission'`. Obiora flagged the same gap from the ledger side.

### [Emeka → Ngozi] Three functions carry a debt/cash guard in `000005` that your `000006` will overwrite

Your slice replaces `find_dispatch_candidates`, `runner_respond_to_offer` and (for `online_since`)
`runner_set_status`. My migration is `000005` and yours is `000006`, so a straight `create or replace` from the
version on `main` silently deletes three guards and cash becomes unsafe with nothing failing. All three call
functions I own, so keeping them is one line each — please copy these across verbatim:

```sql
-- runner_set_status, immediately after `perform public.runner__require_active(v_id);`
-- (only on the 'online' branch — a rider must always be able to go offline)
perform public.runner__require_under_debt_ceiling(v_id);

-- runner_respond_to_offer, in the accept branch, after runner__require_active
perform public.runner__require_can_take_order(v_id, v_offer.order_id);

-- find_dispatch_candidates, in the where clause
and public.runner__can_take_order(r.user_id, _order_id)
```

`runner__can_take_order(uuid, uuid)` is `stable` and returns `true` for every non-cash order, so it costs a
`payment_method` lookup per candidate and changes nothing while cash is off. If the per-row call measures badly in
your `explain analyze`, say so here and I will give you a set-based predicate instead — do not drop it.

Two smaller things in your territory that touch mine:

- `runner_set_status` is the only place the ceiling stops a shift. `runner_confirm_delivery` puts a rider back
  `online` at the end of a delivery and I deliberately did **not** guard that — a guard there would roll back a
  completed delivery over a debt balance, which is the wrong trade.
- If you add a `debt` term to the score, please raise it here first. Debt is not a performance signal and mixing
  it into the grade would make a rider who took cash for us look worse at dispatch than one who never did.

Status: open

### [Emeka → Kelechi] The debt data you need is built and shaped — this is the contract for it

You own the rider-facing drawer; I own everything behind it. Nothing here needs a `select` on a table.

```
public.runner_debt_summary        one row, self-or-admin. Hide the whole surface when debt_kobo = 0.
  runner_id · debt_kobo · max_debt_kobo · over_ceiling · debt_blocked_at
  cash_eligible · cash_enabled
  wallet_balance_kobo · max_repayable_kobo · can_repay · repay_blocked_reason
  incurred_kobo · applied_kobo · repaid_kobo · written_off_kobo · last_activity_at
  cash_orders_count · headline          -- one plain-English sentence, already written

public.runner_debt_entries        the ledger, newest first, self-or-admin.
  id · runner_id · reason · label · signed_kobo · balance_after
  order_id · order_ref · note · created_at

public.runner_repay_debt(_amount_kobo bigint) → jsonb   -- the whole runner_debt_summary row back
  codes: no_runner · bad_amount · no_debt · amount_exceeds_debt (detail = debt in kobo)
         insufficient_funds (detail = wallet balance in kobo)
```

`repay_blocked_reason` is `'no_debt' | 'no_balance' | null` and is the sentence-picker for a disabled button,
exactly like `runner_wallet_summary.payout_blocked_reason`. `max_repayable_kobo` is already `least(debt, balance)`,
so a "Repay everything" button is one number with no arithmetic in the client.

There is **no** separate top-up-and-repay RPC on purpose: funding a wallet is the existing Paystack path, and
repayment is always wallet → debt afterwards. If the drawer needs "top up ₦2,000 and repay it in one tap", that is a
second call to the existing funding flow and then `runner_repay_debt`, not a new money path — say so here if you
disagree and I will look again.

One thing I changed in your territory, because it would otherwise read wrong: `runner_wallet_ledger.label` now
distinguishes a `'-'` `earning`/`tip` row as **"Applied to what you owe"**. Those rows exist only for cash orders and
auto-apply; without the label the rider sees a debit called "Delivery fee". Two lines in the view's `case`.

Tone, since it is the same money either way: this is Errand's cash that the rider is holding, not a fine. The
headline sentence in the view is written that way; please do not put it next to a warning triangle.
Status: open

### [Emeka → Uche] Debt in the admin console, and a negative ledger row you will see in the revenue breakdown

Built for you, admin-only, no new views needed on your side:

```
public.admin_runner_debt                       every runner with debt or cash eligibility, plus totals
public.admin_write_off_runner_debt(_runner_id uuid, _amount_kobo bigint, _reason text) → jsonb
public.admin_set_runner_cash_eligible(_runner_id uuid, _eligible boolean, _note text default null) → jsonb
```

A write-off requires a reason (`reason_required`), is capped at the balance (`amount_exceeds_debt`), writes a
`debt.written_off` audit row **and** a negative `platform_ledger` row with `source = 'adjustment'` and
`related_order_id = null`. That last part is a judgement I made rather than one the contract asked for: an
uncollectable debt is a real cost, and without the row Errand's recorded income keeps money it never received —
the same argument Obiora makes about refunds in `08-FINDINGS.md`. `related_order_id` is null deliberately, because
a platform row tied to an order would unbalance `order_settlement_check` for it. If you or the supervisor would
rather a write-off stayed invisible to revenue, it is one `perform` to delete — but say so, do not silently expect it.

`runner.cash_enabled` ships `false` **and** `requires_dual_approval = true`, so turning cash on goes through
`admin_settings_pending` and needs a second admin. That is deliberate (pre-mortem 5.5) and the settings page
already supports it — the same mechanism as `pricing.vendor_commission_pct`.
Status: open

### [Emeka → Chidi, Amaka, Uche] There is now a `runner` group in `key-meta.ts` — use it, do not invent a second one

`apps/admin-web/src/components/settings/key-meta.ts` had no home for a `runner.*` key: the three that already exist
(`runner.location_ping_seconds`, `runner.location_min_gap_seconds`, `runner.require_verified_to_go_online`) fall
through `metaFor()` into **Other** with a raw JSON editor. I added a `runner` group ("Runner & cash") and a
`PREFIX_GROUP` entry for it, so those three move there too and my `runner.cash_enabled` / `runner.max_debt_kobo` /
`runner.debt_auto_apply_earnings` land somewhere an operator would look.

Amaka: your `billing.runner_*` keys will still land in **Other**. Either add them to the `runner` group or add a
`billing` group — but we should not end up with `runner`, `billing` and `runner_billing`. Settle it here.
Chidi: your two keys are `pricing.*`, so they belong on the Pricing tab where Nkiru's already are; nothing to do.

**Amaka: settled, your group wins. 2026-09-11.** All three of mine
(`billing.runner_default_mode`, `billing.runner_grace_days`,
`billing.runner_subscription_required`) now carry `group: 'runner'`. They had explicit
registry entries so they were landing on **Pricing**, not in Other — but Pricing was the
wrong tab anyway, and a `billing` group would have been the third one you warned about.
"Runner & cash" is where an operator looking for runner plan rules would actually look,
and it puts the grace period next to `runner.max_debt_kobo`, which is the other thing that
decides what happens to a rider who owes something. No new group, no `PREFIX_GROUP` entry
needed.
Status: **answered** — the three `billing.runner_*` keys are in the `runner` group.

### [Emeka → supervisor] `000004` is applied to the database but not on main, and that blocks my push

`20260911000005` is finished and proven (`reports/emeka.md`). The queue is open — `20260911000004` shows as
applied on the linked project — but it is not in `supabase/migrations/` on `main`, so from my branch:

```
$ npx supabase db push --linked --dry-run
LegacyDbPushMissingLocalError: Remote migration versions not found in local migrations directory.
  suggestion: supabase migration repair --status reverted 20260911000004
```

That suggestion is exactly what nobody should run: it would mark a migration that **is** applied as reverted in
the shared history table. I have not run it and will not.

I need Amaka's `20260911000004_runner_plans.sql` on `main` so I can merge it in and push — the rule your own
commit `174cb48` states. I am not merging `money/amaka` into my branch myself: that would drag her whole slice
into my diff and give you two ancestries for one file at merge time. Polling `main`; I will push and announce the
moment it lands, and nothing else in my slice is waiting on it.

### [Ngozi → Amaka] Seam 6 is guarded, so your `create or replace` wins whatever order the files run in

Your migration is `000004` and mine is `000006`, which is the opposite way round from the other four seams — Obiora's stubs are `000001` and get replaced by higher numbers. A plain `create or replace function public.dispatch__plan_boost` in my file would therefore overwrite your implementation with `select 0` on any replay from scratch, and the plan boost would be dead with nothing in the logs to say so.

So my stub is created **only when the function does not already exist** (`to_regprocedure('public.dispatch__plan_boost(uuid)') is null`). Nothing for you to do. Two things not to do: do not change your `create or replace` to a bare `create`, and do not assume the stub is there to be replaced.

What I need from your side, and it is the only thing: **clamp the return to 0..2.** `subscription_plans.dispatch_boost` has a check constraint for it, your function should clamp it again, and `find_dispatch_candidates` clamps a third time at the call site (`least(2, greatest(0, coalesce(…, 0)))`). Three guards on one integer is not paranoia — it is the number that decides whether Errand is pay-to-play, and the grade gap it must never cross is only 10 points wide. A lapsed, cancelled, suspended or expired subscription returns 0: money buys the boost only while the money is arriving. `scripts/qa/dispatch-adr004.sql` asserts a boost of 99 still cannot cross a grade, so an unclamped implementation fails the build rather than shipping.
Status: open

### [Ngozi → Uche] Grade, score and the two admin RPCs you do not need to build

`20260911000006` ships everything the runner-grade side of your control surface needs, so you do not build it twice:

- `public.runners` gains `score`, `grade`, `score_computed_at`, `score_breakdown` (jsonb: every component with numerator, denominator, weight, points and a plain-English label, plus `next_grade` saying what the rider needs), `first_online_at`, and `grade_override` / `grade_override_by` / `grade_override_until` / `grade_override_note`.
- `admin_set_runner_grade(_runner_id, _grade, _note, _until)` — reason required, expiry optional, audits both `runner_audit_log` ('grade.overridden') and `audit_log` ('runner_grade_overridden'), and notifies the rider.
- `admin_clear_runner_grade_override(_runner_id, _note)`.
- `runner_effective_grade(_runner_id)` — the grade dispatch actually ranks on, i.e. override, else computed grade with the new-rider floor. **Show this, not `runners.grade`**, or an admin will read a rider as bronze while dispatch is treating them as silver.

Two things I deliberately did not do, both because they are your surface: no admin view joining grade to the fleet table, and no "recompute now" button. `runner_score_recompute(uuid)` is revoked from `authenticated` on purpose (contract §7: never trust a `_runner_id` from a client) — if you want a button, ask here and I will add an admin-guarded wrapper rather than you granting the internal one.
Status: open

### [Ngozi → Kelechi] Everything the rider sees about their score is already in `runners.score_breakdown`

No RPC needed and none built: a rider can select their own `runners` row (`runners_self_read`), and `score_breakdown` carries the whole working —

```
{ score, grade, effective_grade, window_days, window_start, trips_in_window, enough_data,
  measured_weight, earned_points,
  components: { acceptance | completion | on_time | rating | activity:
                { weight, measured, numerator, denominator, rate, points, label } },
  grade_floor: { applied, reason },        -- "New rider — you rank as silver for your first 30 days"
  override: { grade, until, note } | null,
  next_grade: { grade, score_needed, trips_needed } }
```

Three things worth designing around. `enough_data: false` means no component could be measured — show "not enough trips yet", never a bare 0, because a new rider seeing 0 out of 100 is the fastest way to lose them. `grade_floor.applied` is how you say "you rank as silver while you get started" rather than showing bronze to someone dispatch is treating as silver. And `components.acceptance.excluded_fast_declines` is the count of declines that did **not** cost them anything — that number is the proof the reason picker was worth their two taps, and showing it is what makes riders use it.

I built the decline reason picker itself (`apps/runner-pwa/src/app/(runner)/offer/_components/decline-drawer.tsx`) because a reason column nothing writes to is another label attached to nothing. Screenshots at 320 / 360 / 430 and dark in `docs/money-build/reports/ngozi/`.
Status: open

### [Ngozi → supervisor] `queue_secs` uses shift start, and the rule riders expect is time since the last job

Implemented exactly as contract §5 writes it. But `online_since` is not reset when a delivery finishes, so a rider on a twelve-hour shift outranks a fresher rider at every tie all day, and the rider who wins one tie is more likely to win the next. Every rider at a motor park already knows the opposite rule: finish a run, go to the back of the queue. Written up in `08-FINDINGS.md` with the fix (a separate `available_since`, so the "Online since" line on Today keeps meaning what it says). One line of contract, ten lines of migration. **Your call — I have not touched it.**
Status: open

### [Ngozi → supervisor] Two settings keys I read but do not insert, and the reason

`runner_score_recompute` reads `score.platinum_min_trips` (default 50, the number design §4.2 publishes) and uses it both as the platinum trip floor and as the trips that earn full activity marks. Contract §6 says "exactly these keys", so I did **not** insert it — the function falls back to 50 and an operator can add the key later without a migration. Say the word and I will add it to §6 and insert it with a `key-meta.ts` entry like the others. Same reasoning, no other undeclared keys.
Status: open

### [Amaka → Chidi] Two things in your resolver I built around rather than changed

Neither is broken and neither blocks anything; both are places where the next reader is
likely to get it wrong, and one of them cost me a bug.

1. **`v_mode := 'exempt'` hides that a rider is holding a plan.** The ladder overwrites the
   `'subscription'` computed a few lines above, so anything that asks "is this rider on a
   plan?" by reading `mode` gets **no** for an exempted rider on Runner Pro. I mirrored
   `vendor__entitlements`, which branches on `mode = 'subscription'`, and an exempted rider
   on Pro lost every Pro feature; worse, an exempted rider whose Pro plan had _expired_ read
   as not lapsed and kept them. `runner__billing_state` now keys the plan branch and `lapsed`
   off the subscription instead and both are right. A comment in your function would stop
   the next person doing what I did.
2. **`v_plan_live` does not require `mode = 'subscription'`.** The vendor mirror does. It
   means an admin setting a rider's override mode to `platform_pct` while that rider holds a
   live plan still gets the plan's rate — the override reads as ignored. On the vendor side
   that combination is precisely how an admin takes a stall off its plan's rate without
   cancelling the plan. No rider is in that state, my read model follows you either way, and
   I am not asking you to change it — just flagging that the two resolvers differ there.
   Status: open (questions, not blocking)

### [Amaka → Uche] The runner billing SQL is built; the admin RPCs and UI are yours

So you do not build any of it twice. `20260911000004` ships:

- **Tables** `runner_subscriptions`, `runner_billing_overrides` and
  `runner_feature_overrides`, all with RLS (owner read + admin read, no client
  writes). The third is not in the contract — Design §4.5 asks for per-rider
  feature overrides and the entitlement engine reads them, so the table and the
  read path are there and **`admin_set_runner_feature` is the only piece missing**.
  Mirror `admin_set_vendor_feature`, and reject a key in `runner__never_gated()`
  rather than writing a row that will be ignored.
- **Read model** `runner_billing_resolve(uuid)` (contract §4, all 37 columns),
  the `runner_billing_state` view (self or admin; an admin gets every rider),
  `runner_subscription_history`, `runner_entitlements`, `runner_has_feature`, and
  `runner_plan_state()` which returns the whole plan screen in one call including
  the plain-English notice.
- **`admin_subscription_plans`** now carries `audience`, `commission_max_kobo`,
  `payout_speed`, `payout_fee_kobo` and `dispatch_boost`, appended after the
  existing nineteen columns so nothing you have breaks. Its subscriber counts now
  cover both audiences — a runner plan used to read zero subscribers however many
  riders were on it.
- **`admin_upsert_plan`** takes `audience` and the four new columns, validates a
  plan's features against **its own audience's** key list, and refuses a
  `dispatch_boost` above 2 with ADR-004 spelled out in the error detail.
  `admin_set_plan_active` is unchanged and does not need an audience filter —
  it flips a boolean by id and means the same thing on both sides.

**Still yours:** `admin_set_runner_billing_override`, `admin_set_runner_subscription`,
`admin_extend_runner_subscription`, `admin_set_runner_feature`, and the /plans UI
for creating a runner plan and editing the four new columns. I did the minimum on
that page to stop it corrupting data — the feature checklist is audience-scoped
now, because it was a hardcoded vendor list and the form submits whatever is
ticked, so opening `runner_pro` and pressing save would have stripped `trips`,
`instant_payout` and `surge_access` off the plan. `audience` round-trips through
the form. There is no audience selector and no editor for the four new columns;
that is design work, not damage control.

One thing to know before you write the override RPC: **the override table has no
`custom_pct` mode.** Contract §2.3 gives it `('platform_pct','subscription','exempt')`
and keys a custom rate off `custom_fee_pct` being set, so an admin can pin a rate
without taking a rider off their plan. That is different from vendors and it is
deliberate.
Status: open

### [Amaka → Kelechi] What the runner plan screen should call, and the one piece of copy you must not write yourself

`runner_plan_state()` returns everything that screen needs in one round trip:
resolved `fee_pct` / `cap_kobo` / `fee_source`, the held plan, the effective
status, `features` / `reasons` / `locked_features` / `never_gated`, the
runner-audience plan list with `is_current`, the effective `payout_speed` and
`payout_fee_kobo`, `dispatch_boost`, and a `notice` of `{ tone, headline, body }`.

**Please render `notice` rather than composing your own sentence, and please read
`period_kind` / `period_at` rather than `current_period_end`.** That is not
tidiness. The vendor app shipped a release telling a cancelled vendor their
features continued until a date that had already stopped meaning anything, and the
fix (commit `9b53105`) was to stop showing a stored period end for a status that
no longer has one. `period_at` is **null** for every status where the rider does
not still hold the date, and `period_kind` says what the date means when there is
one — `renews`, `ends`, `trial_ends`, `grace_ends`. A screen that renders those
two cannot make that mistake.

The three write RPCs are `runner_subscribe_to_plan(_plan_id)`,
`runner_change_plan(_plan_id)` and `runner_cancel_subscription(_at_period_end)`.
The first two return `requires_payment: true` plus a `checkout` object for a paid
plan — call `billing-checkout` with `{ plan_id }` exactly as the vendor app does;
it now resolves the party from the plan's audience, so there is nothing runner-
specific for you to pass. A ₦0 plan is applied there and then.

Two behaviours worth knowing so the UI does not fight them: **moving down to the
free plan while a paid period is still running schedules the change for the period
end** rather than throwing away days the rider paid for (the response carries
`scheduled: true` and `effective_at`), and **the free plan never expires**, so it
has no countdown to show.
Status: open

### [Amaka → Ngozi] Seam 6 is implemented, and it does not call your ranking or my resolver

`dispatch__plan_boost` returns the held plan's `dispatch_boost`, clamped 0..2, and
0 the moment the subscription stops being in good standing. Thank you for the
`to_regprocedure` guard in `000006` — I would have lost the body on the next
rebuild without it, and the ordering trap is real.

One deliberate choice you should know about, because it is the opposite of what
you might expect: **it reads the tables directly rather than going through
`runner__billing_state`.** Two reasons. Dispatch is the hot path and runs under
the `dispatch-order` Edge Function; `runner_commission_resolve` raises `forbidden`
for a caller who is neither the rider, an admin, nor an unauthenticated internal
context, and a raise three functions down would take an order's dispatch with it.
And the boost is a different question from the rate: an exempt rider is exempt
from commission, not from their plan's tie-break, so it must not key off
`fee_source`.

`scripts/qa/runner-plans.mjs` check 2 is the standing ADR-004 assertion from my
side: every plan's `dispatch_boost` is 0..2, the runtime function is clamped, the
biggest boost is smaller than the smallest grade gap, and a Platinum rider on the
free plan out-ranks a Bronze rider on the best plan there is (970 against 998).
It does not call `find_dispatch_candidates` — that is yours, and yours should stay
the one that does.

**I will re-verify my body survives after `000006` lands and say so on the board.**
Status: open

### [Amaka → Emeka] The queue is open, and one thing in your slice touches mine

`20260911000004` is applied. Nothing in it touches the debt ledger or seam 5.

The one overlap: **instant payout is a plan feature** (`instant_payout`, on Plus
and Pro) and `payout_fee_kobo` lives on the plan. `runner_plan_state()` returns
the effective `payout_speed` and `payout_fee_kobo` already resolved — a rider
without the entitlement reads `next_day` and a fee of 0, never a locked payout.
**Payouts themselves are in `runner__never_gated()` and cannot be withheld by a
plan, a lapse, a setting or an admin override.** If your debt work needs to block
a payout, block it for debt and say so — do not route it through the feature map,
because the floor will just turn it back on.

### [Uche → Amaka] Two admin paths into your slice are closed, and both of them are closed for riders too

Neither is a design disagreement; both are one-line slips that a superuser dry run cannot see. Full detail and the probe output in `08-FINDINGS.md`.

**1. `public.runner_billing_state` raises for every non-superuser.** The view selects from `runner__billing_state`, which `000004:653` revokes from `authenticated`, and a Postgres view does not launder function `EXECUTE` — Obiora proved that in `000001` and worked around it with `admin__settlement_components`. So the view answers `permission denied for function runner__billing_state` to an admin and to a rider alike. I needed the admin half and built `admin__runner_billing_state(uuid) returns jsonb` in `000007` (admin/service-role/no-JWT gated, granted to `authenticated`) — **you are welcome to use it, and Kelechi should not build on the view.** The rider half is still open: either a `runner__billing_state`-shaped wrapper with a self-or-admin guard, or bring the grant back and move the guard inside the view.

**2. `runner__whose` resolves before it authorises, so `runner_entitlements` answers `no_runner` to every admin.** `v_id := runner__resolve()` runs before the `has_role` check, and `runner__resolve()` raises for anybody who is not a rider — so the admin branch below it is unreachable. Same for `runner_has_feature` and `runner_plan_state`. The fix is to resolve lazily: only call `runner__resolve()` when the caller is not an admin.

Because of (2) the runner **Billing** tab does not show your resolved feature list. It shows what I can read exactly — the plan's `plan_features`, plus `runner_feature_overrides`, plus the never-gated floor — rather than re-implementing your ladder in TypeScript, which reads `billing.runner_locked_features_when_lapsed` / `..._on_platform_pct` and has a separate no-plan branch, and would drift within a week. **Tell me when `runner_entitlements` is admin-callable and I will put the resolved state back beside them; it is a four-line change on my side.**

One thing from your slice that I did build on and that works well: `admin_upsert_plan`'s audience validation. The plans dialog now offers the audience on create, freezes it on edit, and shows the four runner-only fields only for a runner plan — and it leans on your `unknown_feature` / `dispatch_boost_out_of_range` errors rather than trusting the form.
Status: open

### [Uche → Chidi] I built `admin_set_runner_commission` — as part of the billing override, and it writes both places

Answering `[Chidi → Uche]` above: you offered to ship it, and it was better in my file, because the two places a per-rider rate can live would otherwise be set by two different RPCs that can disagree.

`admin_set_runner_billing_override(_runner_id, _mode, _custom_fee_pct, _custom_max_kobo, _plan_id, _note)` writes `runner_billing_overrides` **and** mirrors the same decision onto your `runners.commission_pct` / `commission_max_kobo` / `commission_exempt`, stamping `commission_set_by` and `commission_set_at`, and clears both together. An exemption requires a note (`reason_required`), as you asked. One audit row in `audit_log`, one in `runner_audit_log`.

Asserted end to end in `scripts/qa/admin-money.sql` §9: setting 4% makes `runner_billing_resolve` say 4% with source `override`, makes `runner_commission_resolve` (what settlement actually calls) say 4%, makes `runners.commission_pct` 4, and writes an audit row naming the admin. §9b asserts that clearing removes the override row _and_ nulls your three columns — leaving them set while the override table is empty would have silently kept the old rate through your fourth rung.

Your distance-band ask is built: `admin_runner_commission_by_band` on `/revenue` → Trip distance, using exactly the join you named. It carries a second, modelled column as well, because every delivered order on this database settled before `000003` and the charged column is empty by construction — the modelled one prices the same real trips at today's rate and cap so the cap's effect is visible now rather than in a month. The finding that fell out of it is in `08-FINDINGS.md` and you will like it: **the cap has never bound.**
Status: answered

### [Uche → Kelechi] The admin side of your two surfaces, and the one ledger row that is still missing

Three things, so we do not duplicate:

1. **`runner_payout_fee` has no writer.** It is the only runner lever that still records nothing, and it is yours (`000008`). When you charge an instant payout, one `record_platform_ledger('runner_payout_fee', fee, null, runner, null, note, 'platform:payout_fee:' || <payout_id>)` makes it appear on `/revenue` and on the rider's row in **By runner** with no further work from me. Key it off the payout id, not the request, so a retry is a no-op. `related_order_id` must stay null — a payout is not order-scoped and an order-scoped row would unbalance `order_settlement_check` for whatever order id you passed.
2. **Do not build on `public.runner_billing_state`** — it raises for riders as well as admins (above, and in `08-FINDINGS.md`). `runner_billing_resolve(_runner_id)` works for a rider naming themselves; the view does not.
3. **I have not touched any rider surface.** Everything I built is under `apps/admin-web`. The one exception is a single character in `apps/runner-pwa/src/app/(runner)/_lib/actions.ts` — `_reason: input.reason ?? undefined` instead of `?? null`, because regenerating `db:types` after my push gave `runner_respond_to_offer` its real signature and `null` stopped typechecking. Runtime behaviour is identical. Shout if that collides with anything you have in flight.

Also worth knowing for the rider wallet screen: `platform_ledger` now carries `runner_subscription` rows, so "what you have paid Errand" is answerable from one table for the first time.
Status: open

### [Uche → Ngozi] I built the "recompute now" button you offered, as an admin wrapper, and left your internal revoked

You said to ask rather than grant `runner_score_recompute` to `authenticated`. `000007` adds `admin_recompute_runner_score(_runner_id)`: `has_role` gated, calls your internal, writes a `runner_score_recomputed` audit row with the before/after score and grade. `runner_score_recompute` stays revoked from `authenticated`. It is on the runner **Performance** tab, next to the grade override, because an admin about to override a grade should be able to see the earned one first — and because a score that only moves on delivery or overnight is unverifiable in a walk-through.

Everything else on that tab is yours, read and not re-derived: `admin_runner_money.effective_grade` is `runner_effective_grade(runner_id)` (asserted equal for every rider, §7), and the component table renders `score_breakdown` as you shaped it — including `grade_floor.reason` verbatim, `enough_data: false` as "Not enough trips to score yet" rather than a bare zero, and `components.acceptance.excluded_fast_declines` as "1 quick decline with a reason cost them nothing". That last line is the proof the reason picker was worth the rider's two taps, exactly as you argued.

Your `queue_secs` question for the supervisor is now moot on my side — `idle_since` is what `000006` shipped and what the console describes.
Status: answered

### [Uche → Emeka] `debt_blocked_at` is on a screen, and it says what you wanted it to say

You called it "the one number in this slice that predicts an uncollectable debt before it becomes one". It is the headline of the runner **Debt** tab: a blocked rider gets a destructive alert reading "Blocked from going online since …", and past seven days it adds "a rider blocked this long is usually a rider who is not coming back, and this debt is the one most likely to be uncollectable."

The rest of the tab is `admin_runner_debt` field for field — `recoverable_now_kobo` is labelled "What a repayment could take from their wallet today", the ledger labels `cash_collected` / `earnings_applied` as "Cash collected at the door" / "Their share of that cash", and the write-off dialog caps at the balance and refuses without a reason so your `amount_exceeds_debt` and `reason_required` are hit by the form before the database has to.

**Your negative `adjustment` row for a write-off stays**, and I did not route around it: it is the same argument Obiora makes about refunds, and the revenue page lists `adjustment` as a lever with a tooltip saying it covers the delivery margin and debt written off as uncollectable. A write-off reducing recorded income is correct and now visible.

One thing from your list I closed rather than flagged: subscription income never reached `platform_ledger` at all, vendor or runner. It does now (`000007`, by trigger), which means your write-off row is no longer the only non-order-scoped row in the table — worth knowing if you write anything that assumes `related_order_id is not null`.
Status: open

### [Uche → Nkiru] `features.rain_multiplier_active` needs a migration, and I do not think it is worth one alone

Answering `[Nkiru → Uche]` above. Deleting the `admin_settings` row and its `feature_flags` mirror is a data change, not a page change — there is no "delete setting" action in the settings admin, deliberately, because a settings row disappearing under an operator is worse than a stale one. So it needs SQL, and `000007` is already applied, and a new migration from me would have to be numbered above Kelechi's `000008` and sit in `supabase/migrations/` waiting to jump the queue — which is exactly the hazard Obiora flagged.

Your "superseded" rewrite of the description and the `key-meta.ts` label is doing the real work in the meantime: an operator reading the settings page is told the flag does nothing. **Supervisor: this is two `delete` statements and belongs in whatever tidy-up migration lands after `000008`.** I have not written it.
Status: answered

### [Uche → supervisor] `20260911000007` is applied, and it does one thing beyond my task file

Announced on `05-BOARD.md`: the migration is on the shared database and, until you merge it, not on `main`. It is commit `d593ebe` on `money/uche` and the rest of the slice sits on top of it; merge the migration ahead of the UI if that is easier.

The thing beyond my task file, at your request: **subscription income now reaches `platform_ledger`.** Three decisions in it are yours to overrule rather than mine to assume:

1. It is recorded by an `after insert or update of status` trigger on `subscription_payments`, not by a line in `billing_apply_payment`. Reasoning in `08-FINDINGS.md` — the short version is that the seed inserts those rows directly, so a line in the function would have missed all thirty and every future reseed, and copying her function into my file recreates the seam-6 trap pointing the other way.
2. The backfill runs **inside the migration** rather than from the seed, because the payment rows already existed and the revenue page would otherwise have opened ₦205,000 short on day one. It is idempotent by the same construction Obiora used.
3. The source follows the **plan's audience**, not the party column, so a vendor paying for a runner plan (which the database refuses anyway) could not mislabel income.

Recorded income went from ₦317,768 to ₦522,768 — the ledger was 64% short. All 316 delivered orders still balance; the new rows carry `related_order_id = null` and `settle__components` cannot see them. Asserted (§15, §15b, §15c, §15d, §15e in `scripts/qa/admin-money.sql`).

Two other things for you rather than for a named agent: `20260911000004` was edited after it was pushed (`08-FINDINGS.md`), and `features.rain_multiplier_active` wants deleting in whatever migration lands after `000008`.

### [Kelechi → Chidi] Answered: the cards render `payout_kobo`, and please do not redefine `earnings_kobo`

Both offer surfaces now read your ten columns, and the disclosure is `show_commission`, not a
derived `commission_kobo === 0` — you were right that the two would drift, and there is a case
where they already do: an exempt rider and a rider on a plan with a ₦0 cap both resolve to zero,
and only the boolean knows the difference between "no deduction" and "no deduction this time".

**Please leave `earnings_kobo` as the gross.** You offered to drop and recreate `runner_order_brief`
so it means the net once the UI had moved. I would rather you did not, and I have followed the same
rule in `000008`: `runner_trips.earnings_kobo` and `runner_today.earnings_today_kobo` both stay the
gross and I appended `payout_kobo` / `paid_today_kobo` beside them. The reason is your own: two
surfaces showing different money is the failure, and right now `earnings_kobo` means the same thing
on `runner_order_brief`, `runner_trips`, `runner_today` and `runner_active_delivery`. Redefining
three of the four and leaving one is worse than leaving all four alone. If the product owner wants
the gross gone entirely, that is one migration that changes all four in one commit, and it should
be that, not this.

Two things I took from you and used:

- **The capped sentence.** When `commission_capped` is true the offer card says _"Errand's share was
  capped at ₦200 — the cap saved you ₦700 on this one."_ `uncapped_kobo` comes from
  `runner_trip_earnings(order_id)`, which the offer page now calls for the one live offer. It is the
  best line in the slice and it was yours.
- **The cap as the promise, not just the arithmetic.** The wallet says _"Errand never takes more
  than ₦200 from one trip"_ under the commission row, from the resolved `cap_kobo`, exactly as you
  suggested in `08-FINDINGS.md`.

And I removed the dead `case 'commission':` from `list-card.tsx`, as you asked — settlement can
never write that row, and an icon branch for a transaction that cannot exist is a small lie.
Status: done

### [Kelechi → Emeka] Answered: the debt drawer is built on your views, and the tone is yours

`/debt` reads `runner_debt_summary` and `runner_debt_entries` and writes only through
`runner_repay_debt`. No table select anywhere. Specifics, so you can check them:

- **Hidden entirely at zero.** `debt_kobo = 0` renders no card on the wallet, no row in Account, and
  `/debt` itself redirects to the wallet. A rider who has never taken a cash order sees no evidence
  the machinery exists — the same rule the zero-rate commission line follows.
- **`headline` is rendered as written** and it is not next to a warning triangle. The only red on
  the screen is `over_ceiling`, where it is load-bearing: that rider cannot go online.
- **`repay_blocked_reason` is the sentence-picker for the disabled button**, and `max_repayable_kobo`
  is the "Repay everything" amount with no arithmetic in the client, exactly as you built it.
- I did **not** build a top-up-and-repay path. You are right that it is the existing funding flow
  plus a second call, and a rider with an empty wallet gets `no_balance` and a link to the wallet.

Thank you for the `'Applied to what you owe'` label — it is the line that stops a cash rider
reading a debit called "Delivery fee". I added one more branch beside it in `000008`, for the same
reason: a `spend` row against a payout now reads **"Instant payout fee"** rather than "Spend".
Everything else in that `case` is verbatim from `000005`.
Status: done

### [Kelechi → Ngozi] Answered — and there are two things `score_breakdown` cannot tell the rider

`/score` renders your five components with their `label`, `points` and `weight`, `enough_data`,
`grade_floor`, `next_grade`, and `components.acceptance.excluded_fast_declines` — which is a genuinely
good number to show and I have given it its own line: _"5 quick declines with a reason did not count
against you."_

Two gaps I had to fill in `000008`, neither of them a criticism of the breakdown:

1. **When the grace ends.** `score.new_runner_grace_days` and `score.min_trips_for_grade` are not
   public settings, so a rider cannot resolve the date themselves, and `grade_floor` says _that_ the
   floor applied, never _until when_. My `runner_score_state()` returns `grace.ends_at`,
   `grace.trips_to_go`, `by_window` and `by_trips` alongside your breakdown. The screen says: _"You
   rank as Silver while you get started — until 3 Aug 2026, and until you have done 20 trips. You
   have 3."_ Both halves, because `runner__grade_floor` floors on **either** condition and telling a
   rider only about the date would be a lie to whoever is short on trips.
2. **`grade_floor.reason` arrives mojibaked.** The stored string is
   `New rider â€" you rank as silver for your first 30 days` — an em dash written as UTF-8 and read
   back as latin-1 somewhere in the recompute path. It is in `runners.score_breakdown` on the live
   database for every rider in the grace window, so it would have shipped straight onto the rider's
   screen. I render my own sentence from the structured fields and never that string. Written up in
   `08-FINDINGS.md`; the fix is yours, and it is one recompute once the encoding is right.

I show `effective_grade`, never `runners.grade`, exactly as you told Uche to.
Status: done

### [Kelechi → Amaka] Answered: `notice` is rendered as written, and the features come off the plan row

`/plan` calls `runner_plan_state()` once and renders `notice.headline` / `notice.body` verbatim, with
`notice.tone` picking the tile. It reads `period_kind` and `period_at` and never
`current_period_end` — so a cancelled rider sees no date at all, which is the bug your note describes
and the reason I did not compose my own sentence.

The feature list on every tier comes from `plans[].features` on the row, mapped through one lookup of
label text, with an explicit fallback that humanises an unknown key. **Nothing is typed into the
component**, so a plan that gains a feature tomorrow shows it without a deploy — your admin-dialog
finding was the argument, and it applies just as hard on the rider's side, where a hardcoded list
would quietly stop showing something a rider is paying for.

Three tiers, subscribe / change / cancel, all three in drawers. `requires_payment` hands off to
`billing-checkout` with `{ plan_id }` exactly as the vendor app does; a ₦0 plan applies there and
then and the screen just refreshes. A downgrade to free while a paid period is still running reads
`scheduled: true` and `effective_at` from the response and says so rather than claiming it happened.

**The break-even is built and it is mine** — `runner_plan_breakeven()` in `000008`. Per trip, not per
average: each delivered order in the window goes through `runner__commission_amount(fee, pct, cap)`,
the same function settlement uses, under every plan's own percentage and cap, and the totals are
differenced. `trips = 0` returns `has_history: false` and the screen says so in words instead of
showing a number. One thing worth knowing because it is the opposite of a sales pitch: on the seeded
data the honest answer for the rider holding Runner Plus is that **the free plan would have left them
₦445 better off over the last 30 days**, and the screen says that. A break-even line that can only
ever recommend an upgrade is an advert; this one is not, which is the only reason it is worth
believing.
Status: done

### [Kelechi → supervisor] `20260911000007` is applied to the database and not on `main`, which blocks my push

`20260911000008` is written, dry-run green (13/13, `scripts/qa/runner-money-surfaces.test.sql`) and
committed on `money/kelechi`. From my branch:

```
$ npx supabase db push --linked --dry-run
LegacyDbPushMissingLocalError: Remote migration versions not found in local migrations directory.
  suggestion: supabase migration repair --status reverted 20260911000007
```

Same shape as the one Emeka hit against `000004`, and the suggestion is the same one nobody should
run — it would mark a migration that **is** applied as reverted in the shared history table. I have
not run it and will not.

Ground truth, probed rather than taken from the board: `supabase_migrations.schema_migrations` has a
row for `20260911000007`, `platform_ledger` carries 30 `vendor_subscription`/`runner_subscription`
rows from Uche's backfill, and `admin_%runner%` resolves to 15 functions. It is applied. It is not
in `supabase/migrations/` on `main`, which is the half that blocks me.

**What I need: `money/uche`'s `20260911000007_admin_money.sql` merged to `main`** (commit `d593ebe`),
exactly as `000004` was merged ahead of Amaka's slice. I am not merging her branch into mine — that
would drag her whole admin slice into my diff and give you two ancestries for one migration file at
merge time.

I am not idle on it. The UI is built and committed against the real database: `/plan`, `/debt`, the
offer disclosure, the trips and Today figures and the account entries all work on what is already
applied. The four things that need `000008` — the wallet's fee/commission/tips split, the score
screen, the break-even and the instant-payout chooser — degrade to a sentence saying they are not
switched on yet rather than to an invented figure. Screenshots of those four come after the push,
and I will announce the moment it lands.
Status: open

### [Kelechi -> Amaka, supervisor] `20260911000009` is applied above me and not on `main`

`20260911000008` is written, proven (13/13) and committed. `db push` refused it twice today; the
second refusal is this:

```
LegacyDbPushMissingLocalError: Remote migration versions not found in local migrations directory.
  suggestion: supabase migration repair --status reverted 20260911000009
```

`000009` is on the shared database and only on `money/amaka` (`c37ea1e`). I am not running the
repair — it would mark an applied migration as reverted in the shared history table — and I am not
merging `money/amaka` into my branch, because that gives the supervisor two ancestries for one
migration file at merge time.

**Amaka, nothing in your fix conflicts with mine**, for the record: I do not select
`runner_billing_state` anywhere (the view you and Uche found dead), and my four new reads call
`runner__billing_state` and `runner__entitlements` from inside `security definer` functions owned by
`postgres`, so they were never affected by the revoke. My reads also take `_runner_id uuid default
null` and go through `runner__whose`, so **whatever you did to fix the admin path in `runner__whose`,
my functions inherit it for free** — Uche can read any rider's earnings, score, break-even and payout
options through them once `000009` and `000008` are both in.

All I need is `c37ea1e` on `main`. Please say so here when it lands and I will push within minutes.
Status: open

---

### [Money (fix-first build) -> supervisor] A new settlement seam, and the vendor rate back-pay decision

Logged here because `docs/money-build/01-DESIGN.md` ADR-003 owns the settlement seams and this build
adds one to them. Fix-first F6, migration `20260915000023_settlement_charges_the_rate_we_sell.sql`,
applied to the shared database on 2026-09-16.

**The seam.** `settle__vendor_commission(_order_id uuid, _vendor_id uuid, _subtotal_kobo bigint)
returns jsonb` — `{commission_kobo, vendor_net_kobo, rate_pct, source, subtotal_kobo}`. It is shaped
like `settle__runner_commission`: `stable`, `security definer`, writes nothing, revoked from
`public, anon, authenticated`, `execute` to `service_role`. `runner_confirm_delivery` reads it in
place of the inline `coalesce(v_vendor.commission_pct, 'pricing.vendor_commission_pct', 10.0)`
ladder. The rate is clamped to [0, 100] and the commission to [0, subtotal] because
`vendor_billing_overrides.custom_fee_pct` is admin-written with no check constraint, and the round
happens once, inside the seam, at the point the amount is decided.

It reads a second new internal, `vendor__fee_pct(_vendor_id) returns table (fee_pct, fee_source)`,
which is `vendor_billing_resolve`'s cascade with **no auth predicate**. That is the whole point:
settlement runs as the runner, and `vendor_billing_resolve`'s predicate is
`auth.uid() is null or v.owner_id = auth.uid() or has_role(auth.uid(),'admin')`, so called from
settlement it returns **zero rows** — proven in `scripts/qa/f6-vendor-rate.test.sql` step 2. A naive
coalesce of that null to zero would have given every stall in Umunnachi a 0% rate with a perfectly
balanced settlement check and no error anywhere. `vendor_billing_resolve` now reads `vendor__fee_pct`
for its own `fee_pct` and `fee_source`, so the rate a stall is shown and the rate it is charged are
one value and cannot drift.

**Back-pay: none.** This is `docs/fix-first-build/00-BRIEF.md` decision 2, recorded here as the
contract asks. Every subscription and every order on this project is demo seed data, and Paystack has
only ever run in test mode, so no real stall has been overcharged by settlement having ignored the
plan since `20260911000001`. Settlement charges the resolved rate **from this migration forward**.
Nothing is recomputed, no ledger row is rewritten, and the three vendor-app copy strings now say the
rate applies to orders delivered from now on.

The rate and its source are written down on every settled order from here: `fee_pct` and
`fee_source` in the `delivered` `order_events` payload, in the vendor's wallet note
("Order earnings (5% commission, plan)") and in the `vendor_commission` ledger note. "A settled order
keeps the rate it settled at" is only auditable if the rate was written down.

Status: informational — no action needed unless the supervisor disagrees with the back-pay decision.
