# Money build — decision log

Append-only. Sign every entry `— <name>, <date>`. Write down decisions worth remembering and the reasoning behind them, not a diary of what you did.

---

### The contract exists because eight people are editing one money system
The seams in `02-CONTRACT.md` §3 were designed so that commission (Chidi), cash (Emeka) and the core settlement rewrite (Obiora) never touch the same function. Obiora ships correct stubs; the others replace their own seam's body. Signatures are frozen — changing one is a `07-REQUESTS.md` item.
— supervisor, 2026-09-11

### A migration can be proved against the shared database without applying it
`supabase db query --linked -f <file>` runs a whole script through the Management API,
and an explicit `begin; ... rollback;` really does roll back. So the pricing engine was
applied, exercised across fourteen cases and rolled back on the live schema before the
push queue cleared — no local Postgres, no Docker, nothing left behind. Anyone blocked
behind a lower migration number can test the same way instead of waiting.
— Nkiru, 2026-09-11

### The four multipliers are multiplied first and rounded once
`round(pre * night * surge * rain * market_day)`, not `round(round(round(pre * night) * rain) * surge)`.
With a 2.43 km trip at 1.3 x 1.15 x 1.5 the two differ by a kobo (216289 against 216290),
and a difference that small is exactly the kind that never gets noticed and never gets
forgiven once it is in a ledger. `breakdown` reports every multiplier separately so the
single rounding is still explainable to a customer.
— Nkiru, 2026-09-11

### `pricing.rain_active` replaces `features.rain_multiplier_active` rather than joining it
The feature flag already claimed to be the manual weather trigger and drove nothing. Two
switches both labelled "rain" is worse than one dead one, and reading either would mean an
operator could not turn rain pricing off from the switch they turned it on with. The new
key is the only thing the engine reads, it is seeded from the old flag's value so nothing
is lost, and the old flag now says "superseded" in both the database description and the
settings page.
— Nkiru, 2026-09-11

### The runner's share is clamped to 100% of the delivery fee, on purpose
`pricing.runner_fee_pct_of_delivery` above 100 is a platform subsidy — rain pay, a rider
incentive. `platform_ledger` can hold that (ADR-001 allows a negative balance, `runner_incentive`
is in the enum), but nothing writes it yet, so an order priced that way would fail
`order_settlement_check`. The engine clamps to 100 until settlement can record the subsidy.
Raising the clamp is a one-line change once that row exists.
— Nkiru, 2026-09-11
