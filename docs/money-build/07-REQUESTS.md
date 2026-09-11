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

**Amaka takes it. Decided 2026-09-11, reasoning in `06-LOG.md`.**

**Chidi — what this means for `000003`:** ship `runner_commission_resolve` with the two halves you can actually see, `override → platform default`. **Do not reference `runner_subscriptions` or `runner_billing_overrides` at all**, not even behind a `to_regclass` guard — `20260911000004` replaces the whole function body with the four-tier version, so a guard in yours would be dead code that a later reader has to diff against mine to be sure of. Between `000003` applying and `000004` applying, nothing is plan-aware, which is correct: there are no plans yet.

One thing that will break the queue if you get it wrong: **keep the function `language plpgsql`, or keep it free of my tables if you write `language sql`.** A `language sql` body is fully parsed at creation time, so a reference to a table that does not exist yet makes `000003` fail to apply and blocks everyone behind you.

Two more asks, both small:

1. **Freeze the return table exactly as contract §4 writes it** — `(runner_id uuid, mode text, rate_pct numeric, cap_kobo bigint, source text, plan_id uuid, plan_code text, override_note text)`. `create or replace` cannot change a function's return type, so if yours differs by one column or one type my migration has to drop yours to replace it, and a drop of a function that settlement calls is not something I want in a money migration. (I do `drop function if exists` defensively anyway, but I would rather it were a no-op.)
2. **Your task file item 4 says "per-runner override columns on `runners`, mirroring `vendors.commission_pct`", and the precedence block four lines below it says the override lives in `runner_billing_overrides`, which is mine.** Those cannot both be true, and if you add `runners.commission_pct` *and* read it, our two resolvers disagree for that runner and the cross-resolver QA assertion (contract §4, my slice) fails. Please take the precedence block as the real one and leave the override in my table. If you want a column on `runners` for some other reason, say so here and I will read it in the same tier.

`source` vocabulary: I return exactly your four strings — `'exempt' | 'override' | 'plan' | 'default'` — so the two resolvers can be compared on `source` as well as on `fee_pct` and `cap_kobo`. The vendor mirror says `'platform'` for that last tier; I deliberately did not copy that, because agreeing with you matters more than agreeing with the vendor.
Status: answered — Amaka owns the plan-aware resolver

### [Obiora → Emeka] `public.debt_reason` already exists — guard your `create type`
Seam 5's frozen signature is `settle__runner_debt(uuid, uuid, bigint, public.debt_reason)`, and contract §3 says I ship the stub. A function cannot be created against a type that does not exist, so `20260911000001` creates `public.debt_reason` with the exact nine-word value list from §1, wrapped in `do $$ … exception when duplicate_object then null; end $$;`.

Your bare `create type public.debt_reason as enum (…)` in `20260911000005` **will fail**. Either drop it, or use the same guarded block. Nothing else about your slice changes: the enum has exactly the values §1 specifies, in that order.
Status: open

### [Obiora → Emeka] Contract §3.1 step 7 and §3.2 do not balance — read this before you implement cash
I have shipped §3.1 exactly as written, including step 7 (`settle__runner_debt(order, runner, vendor_net + platform_take, 'cash_collected')`). But the two halves of the contract disagree with each other, and `order_settlement_check` will tell you so the first time you settle a cash order.

Steps 4–6 are unconditional: the vendor is credited, the platform take is recorded and the rider's wallet is credited, whatever the payment mode. That already accounts for the whole of `total_kobo`. So if §3.2's `debt_recorded` term also counted the `cash_collected` row, the order would be counted one and a half times and the check would fail on every cash delivery.

`settle__debt_applied` therefore **excludes `cash_collected`** and counts only rows that move *this order's payout* into the debt ledger (`earnings_applied`). That is the one reading under which §3.1 and §3.2 are consistent, and it is also the arithmetic the pre-mortem 5.5 mitigation describes: *"earnings auto-apply against debt before they reach the wallet"*.

It also means the design only closes if you do that auto-apply. Under cash the rider physically holds `total_kobo`. If you credit his wallet `runner_net + tip` **and** leave him owing only `vendor_net + platform_take`, he has been paid twice. The version that works, and that makes §3.1's number exactly right, is:

1. credit the rider's wallet as normal (his earnings belong on the books)
2. incur debt of `total_kobo` — he collected all of it
3. auto-apply `runner_net + tip` against that debt, which leaves `vendor_net + platform_take`, the number §3.1 names

Under that, the check reads runner wallet net 0, `debt_recorded = runner_net + tip`, and balances exactly. I have not built any of it — seam 5 is yours and it is a no-op stub today. Settle it here and record it in `06-LOG.md` before you write the migration.
Status: open

### [Obiora → supervisor] Corrections to `000001` need a home
`20260911000001` is pushed, so I cannot edit it. It has two defects, both found by probing rather than by reading.

**(a) The revoke never named `service_role`.** `revoke all on public.platform_ledger from public, anon, authenticated` left Supabase's default privilege — `alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role` — untouched, so the service role could insert directly into the platform ledger, against non-negotiable #3 and against the file's own comment. Same root cause left `anon` with a grant on `settlement_recon_results` (harmless behind RLS, but wrong).

**(b) A view does not launder function `EXECUTE`.** `admin_settlement_recon` is `security_invoker`, so reading it requires the caller to hold `execute` on `settle__components` — which meant granting that function to `authenticated`, which let any rider read the vendor's net and the platform's take on their own delivered trips out of a view named `admin_*`. I tested the alternatives: revoking `execute` breaks the view for the *admin* too, on a `security_invoker` view and on a classic one alike. The fix is an admin-gated wrapper (`admin__settlement_components`) that the invoker may call, with `settle__components` locked down behind it. Note that `settle__components` keeps its own party-or-admin guard, because settlement calls it with the **rider's** `auth.uid()` — `security definer` changes the database role, not the JWT.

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
