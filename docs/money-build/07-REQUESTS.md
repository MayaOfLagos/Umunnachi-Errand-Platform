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
Status: open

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
