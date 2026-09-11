# Chidi — runner commission

Branch `money/chidi` · migration `supabase/migrations/20260911000003_runner_commission.sql`

**Status: done.** `20260911000003` is applied to the hosted project and recorded in
`supabase_migrations.schema_migrations`, announced on the board before and after, types
regenerated, and verified against real seeded data. Five deliveries settled through the real
`runner_confirm_delivery`, each one run twice. All **214** delivered orders pass
`order_settlement_check` with zero drift.

Errand now takes something from a runner, and the rider is told what before they accept it.

**Re-verified after Amaka's `20260911000004` landed.** The `to_regclass` path in the resolver
needed no edit against her real tables — all 38 cases still pass — and the contract §4
cross-agent invariant holds: `runner_billing_resolve` and `runner_commission_resolve` agree on
`fee_pct` and `cap_kobo` for **10 of 10** riders, in all three billing states.

---

## What shipped

| | |
| --- | --- |
| `public.runner_commission_resolve(uuid) → table` | Contract §4, frozen signature. The single source of truth for what rate a rider pays. `stable`, `security definer`, self-or-admin guard inside, granted to `authenticated` + `service_role` — the same shape as `vendor_billing_resolve`. |
| `public.settle__runner_commission(uuid, uuid, bigint) → jsonb` | Seam 2. Replaces Obiora's zero-returning stub. Same signature, same five-key return, still `stable`. Calls the resolver and nothing else. |
| `public.runner__commission_amount(bigint, numeric, bigint) → bigint` | `immutable`. The **only** place in the codebase a fee is multiplied by a rate. One `round()`. |
| `public.runner__commission_on(uuid, bigint) → jsonb` | Internal. Resolver + arithmetic in one answer. Both the seam and every disclosure go through it, so the offer card and the settlement cannot disagree. |
| `public.runner_trip_earnings(uuid, uuid default null) → jsonb` | The disclosure for a real order. Resolves the fee through **seam 1**, not a private copy. Granted to `authenticated`, self-or-admin guarded. |
| `public.runner_commission_preview(bigint, bigint default 0) → jsonb` | The disclosure for a hypothetical fee. Resolves the caller with `runner__resolve()` (contract §7). |
| `runner_pending_offers`, `runner_active_delivery` | Ten disclosure columns each, **appended**. No existing column renamed, retyped or reordered, so `select('*')` in the runner PWA keeps working and picks them up for free. |
| `runners` | Six `commission_*` columns, the runner equivalent of `vendors.commission_pct`. |

**New settings**, both at the contract's defaults, both private:

| Key | Default | `key-meta.ts` |
| --- | --- | --- |
| `pricing.runner_commission_pct` | `10.0` | percent 0–100, with consequence copy for 0% and for >20% |
| `pricing.runner_commission_max_kobo` | `20000` (₦200) | kobo, with the "riders repeat this number" consequence |

---

## The rule, in one line

```
commission = clamp( least( round(runner_fee_kobo × rate_pct / 100), cap_kobo ), 0, runner_fee_kobo )
runner wallet += runner_fee_kobo − commission     (+ the whole tip, always)
platform_ledger += commission                     source 'runner_commission'
```

`round()` happens once, before the cap, and nowhere else. `least(x, null)` is `x` in Postgres, so
a null cap means uncapped with no branch — which is why a **negative**
`pricing.runner_commission_max_kobo` reads as "no cap at all" rather than "a cap of zero".

Commission is computed on `runner_fee_kobo`, never `delivery_fee_kobo`, and **never on the tip**.
That last one is structural rather than disciplinary: seam 2 is handed `_runner_fee_kobo` and is
given no way to reach `orders.tip_kobo` from it. `_order_id` is deliberately unused.

### Resolution precedence

```
runner_billing_overrides.mode = 'exempt'  OR  runners.commission_exempt   →  exempt    0%, no cap
runner_billing_overrides.custom_fee_pct is set                            →  override  cap = custom_max_kobo ?? platform cap
an active (or admin-forced) plan                                          →  plan      cap = plan.commission_max_kobo ?? platform cap
runners.commission_pct is set                                             →  override  cap = runners.commission_max_kobo ?? platform cap
otherwise                                                                 →  default   pricing.runner_commission_pct / _max_kobo
```

An exemption sits **above** the plan and a per-rider rate sits **below** it. That asymmetry is
deliberate and the reasoning is in `06-LOG.md`: a rider paying ₦5,000/month for Runner Pro must
not be charged 10% because of a stale column, but a rider buying a plan is not a reason to start
charging someone an admin deliberately exempted. A lapsed subscription falls to the platform
default, never to 0 and never to the lapsed plan's rate.

---

## Evidence: five settlements, each run twice

Real orders, settled through `runner_confirm_delivery` with `auth.uid()` set to the rider, on the
shared hosted database. `E12748`–`E12752`. Every figure below was read back out of
`platform_ledger`, `wallet_transactions` and `order_settlement_check` afterwards.

### 1 · `E12748` — the acceptance criterion. Default 10%, cap ₦200, Emeka Ude

```
offer card (before acceptance):   Fee ₦810 · Errand 10% −₦81 · You ₦729

platform_ledger                   vendor_commission  +₦480.00
                                  service_fee        +₦120.00
                                  runner_commission   +₦81.00     ← the new row
wallet_transactions (rider)       earning            +₦729.00
runner_audit_log                  commission.charged  { commission 8100, rate 10.0, cap 20000, source default }
order_settlement_check            balanced = true, drift 0
second run                        bad_status — ledger and wallet byte-identical
```

> *Given the default 10% rate, a ₦200 cap, and a runner with no plan and no override, when a trip
> with a ₦810 runner fee settles, then the runner is credited ₦729, and platform_ledger holds
> +₦81 with source runner_commission, and order_settlement_check balances.* ✓

### 2 · `E12749` — the cap binds. ₦4,000 fee, Chukwudi Okoro

```
offer card:                       Fee ₦4,000 · Errand 10% −₦200 · You ₦3,800
commission                        ₦200, not ₦400
wallet_transactions (rider)       earning            +₦3,800.00
platform_ledger                   runner_commission  +₦200.00
order_settlement_check            balanced = true, drift 0
second run                        bad_status — nothing changed
```

> *…then the commission is ₦200, not ₦400, because the cap binds, and the runner is credited
> ₦3,800.* ✓

### 3 · `E12750` — the tip is untouched. ₦810 fee + ₦500 tip, Ifeanyi Eze

```
offer card:                       Fee ₦810 · Errand 10% −₦81 · You ₦1,229
commission                        ₦81 — computed on the FEE only
wallet_transactions (rider)       earning +₦729.00   and   tip +₦500.00
                                  ₦1,229.00 in total
platform_ledger                   runner_commission  +₦81.00
order_settlement_check            balanced = true, drift 0
second run                        bad_status — nothing changed
```

> *…then the commission is ₦81 — computed on the fee only — and the runner receives the full ₦500
> tip.* ✓ Ten percent of ₦1,310 would have been ₦131. It was ₦81.

### 4 · `E12751` — exempt. Uchenna Nnaji, `commission_exempt = true`

```
offer card:                       Fee ₦810 · (no commission line at all) · You ₦810
commission                        ₦0
wallet_transactions (rider)       earning            +₦810.00   — the whole fee
platform_ledger                   vendor_commission  +₦480.00
                                  service_fee        +₦120.00
                                  TWO rows, not three — no runner_commission row exists
runner_audit_log                  no commission.charged row
order_settlement_check            balanced = true, drift 0
second run                        bad_status — nothing changed
```

> *Given a runner whose override mode is 'exempt', when a trip settles, then the runner is
> credited the full fee, and no runner_commission row is written.* ✓

### 5 · `E12752` — per-rider override. Chisom Mbah, 5% capped ₦100, ₦4,000 fee

```
offer card:                       Fee ₦4,000 · Errand 5% −₦100 · You ₦3,900
5% of ₦4,000 is ₦200; the rider's own ₦100 cap binds first
platform_ledger                   runner_commission  +₦100.00
runner_audit_log                  commission.charged  { rate 5.00, cap 10000, source override }
order_settlement_check            balanced = true, drift 0
```

### The whole ledger afterwards

```
vendor_commission   210 rows   ₦161,286.50
service_fee         216 rows    ₦38,427.50
runner_commission     4 rows       ₦462.00     ← this build
```

214 delivered orders, **214 balanced, 0 unbalanced**, checked one by one with
`public.order_settlement_check`.

---

## The disclosure

The task's line, rendered from the data the views now carry:

```
Fee ₦900 · Errand 10% −₦90 · You ₦810
```

Read back as an **`authenticated` rider** (`set local role authenticated` plus their own JWT
claims, not as postgres) from `runner_active_delivery`, on the one genuinely in-flight order:

| column | value |
| --- | --- |
| `ref` | E12696 |
| `earnings_kobo` | 80000 ← the old gross, unchanged on purpose |
| `runner_fee_kobo` | 80000 |
| `commission_kobo` | 8000 |
| `net_fee_kobo` | 72000 |
| **`payout_kobo`** | **72000** ← what actually reaches the wallet |
| `commission_rate_pct` / `commission_cap_kobo` / `commission_capped` | 10.0 / 20000 / false |
| `commission_source` | default |
| `show_commission` | true |

Three things worth saying about the shape:

- **`runner_trip_earnings` asks seam 1 for the fee.** It calls
  `settle__resolve_runner_fee(_order_id)` — the function settlement itself calls — rather than
  keeping its own copy of the `> 0` fallback. The number on the card before acceptance is the
  number that reaches the wallet because they are the same call, not because two functions were
  written to agree.
- **`earnings_kobo` was left alone.** It is `delivery_fee + tip`, the gross, and has meant that
  since the runner build. Redefining it quietly is how two surfaces end up showing different
  money. Kelechi renders `payout_kobo`; the swap is written up in `07-REQUESTS.md` and the
  longer-term fix in `08-FINDINGS.md`.
- **`show_commission` is the whole of "zero is invisible".** One boolean on every disclosure,
  rather than four surfaces each deciding with `commission_kobo === 0`.

---

## Zero is a complete no-op

Set `pricing.runner_commission_pct` to `0` and nothing anywhere shows that commission exists:

| | |
| --- | --- |
| the deduction | `round(fee × 0 / 100)` = 0; the rider is credited the whole fee |
| the ledger row | `platform__write` returns null without inserting when the amount is 0 — **no row** |
| the audit row | Obiora's `commission.charged` is gated on `v_comm > 0` — **no row** |
| the offer card | `show_commission = false` on every disclosure — no line, no rate, no "0%" badge |
| the wallet note | `runner_confirm_delivery` writes plain `'Delivery fee'` rather than the "less commission" note |

Three of those five I did not have to build — they were already true — and I verified the whole
set rather than assuming it. `E12751` (the exempt rider) is the proof on live data: two
`platform_ledger` rows where the others have three, no audit row, and `(no commission line)` in
the disclosure.

---

## Security, probed rather than reasoned about

Run as the `authenticated` and `anon` **roles** (not as postgres with claims set), against the
live database:

| Attempt | Result |
| --- | --- |
| rider A reads rider B's rate | `forbidden` |
| rider A reads rider B's trip breakdown | `forbidden` |
| rider calls `runner__commission_on` directly | `permission denied for function` |
| rider calls `settle__runner_commission` directly | `permission denied for function` |
| rider updates `runners` to exempt themselves | `permission denied for table runners` |
| rider reads their **own** rate | ok |
| `anon` reads any rate | `permission denied for function` |

Grants, read out of `pg_proc` / `has_function_privilege`:

| Function | anon | authenticated | service_role | secdef | volatility |
| --- | --- | --- | --- | --- | --- |
| `runner__commission_amount` | no | no | yes | yes | immutable |
| `runner__commission_on` | no | no | yes | yes | stable |
| `settle__runner_commission` | no | no | yes | yes | stable |
| `runner_commission_resolve` | no | **yes** | yes | yes | stable |
| `runner_trip_earnings` | no | **yes** | yes | yes | stable |
| `runner_commission_preview` | no | **yes** | yes | yes | stable |

Every one sets `search_path = public`. The three granted to `authenticated` are granted on
purpose: a Postgres view does not launder function `EXECUTE` (Obiora's finding), so the two rider
views need a function the invoker may call, and each of the three guards self-or-admin internally.

One extra guard I added that nobody asked for: `revoke update (commission_pct, …) on
public.runners from anon, authenticated`. `runners_self_update` is a `for update` policy with no
`WITH CHECK`, and today it is inert only because `authenticated` holds no UPDATE grant on the
table. That is one careless `grant` away from a rider being able to exempt themselves. Written up
in `08-FINDINGS.md`.

---

## The plan question, settled

`07-REQUESTS.md` asked whether Chidi guards with `to_regclass` or Amaka replaces the resolver.
**I took it, and Amaka does not `create or replace` `runner_commission_resolve` in `000004`.**

The resolver reads `runner_billing_overrides` and `runner_subscriptions` through `to_regclass`
plus dynamic SQL, and pulls every column out of `to_jsonb(row)` rather than naming it in the
query text — so a column that does not exist yet reads as null instead of failing to parse. That
last trick is what made one owner cheap: `subscription_plans.commission_max_kobo` arrives with
Amaka's migration, and the resolver reads it today as "no cap" and tomorrow as the real number,
with no edit.

Proved rather than asserted: nine of the 38 test cases build Amaka's schema exactly as contract
§2.3 specifies **inside the test transaction** and run the full plan ladder against it. Active
Plus (5%/₦150), Runner Pro (0%, still invisible), lapsed past the grace window (falls to the
default, not to 0), one day past the period end inside the grace (still the plan), an override
beating an active plan, exempt beating both, a forced plan with no subscription row, and a stale
`runners.commission_pct` correctly **not** overcharging a rider on a plan. All pass, and all of
it is rolled back.

The four object shapes I depend on are tabulated in `07-REQUESTS.md` for Amaka. Recorded in
`06-LOG.md`.

**And then `20260911000004` actually landed, mid-verification.** So the `to_regclass` path stopped
being a simulation. Re-running the suite against Amaka's real tables: **38 of 38, no edit to my
migration.** That is the whole argument for one owner, demonstrated rather than asserted.

The contract's cross-agent assertion — *"it must agree with Chidi's resolver on `fee_pct` and
`cap_kobo` for every runner, and a QA assertion checks exactly that"* — is now case 39 in the
suite, and it passes **10 of 10** across all three seeded states:

| Runner | `runner_commission_resolve` | `runner_billing_resolve` | agree |
| --- | --- | --- | --- |
| Chisom Mbah | override 5.00% cap ₦100 | override 5.00% cap ₦100 | ✓ |
| Uchenna Nnaji | exempt 0% no cap | exempt 0% no cap | ✓ |
| the other eight | default 10.0% cap ₦200 | default 10.0% cap ₦200 | ✓ |

They agree on the `source` label too, which the contract did not require. Amaka honoured the
precedence decision in `06-LOG.md` without either of us editing the other's file.

---

## How to re-run any of this

```bash
npx supabase db query --linked -f scripts/qa/runner-commission.test.sql
```

39 asserted cases, one row per case with `ok = true/false`, everything rolled back at the end —
including a real settlement run twice. Last run: **39 passed, 0 failed**, against the live schema
with Amaka's `20260911000004` applied.

| Group | Cases |
| --- | --- |
| the arithmetic | 11 — the cap, rate 0, cap 0, no cap, null fee, rate > 100, a negative rate, and the single-rounding case (₦812.34 @ 7.5% → 6093, not 6094) |
| the ladder | 7 — default, per-rider rate, exempt, a non-runner, a null runner |
| zero is a no-op | 2 |
| Amaka's plans | 9 — built inside the transaction, see above |
| settlement | 9 — the disclosure before acceptance, the three ledger rows, the untouched tip, `order_settlement_check`, and the second run changing nothing |
| cross-agent | 1 — contract §4: Chidi's resolver and Amaka's read model agree on `fee_pct` and `cap_kobo` for every runner. Skipped, not failed, before `000004` exists. |

It changes settings, sets overrides, invents two tables and settles a delivery. Nothing survives
the rollback.

---

## Looked at, not just typechecked

`key-meta.ts` is the only UI I touched. Screenshots in `reports/chidi/`, captured against a dev
server on port **3921** (ports 3000–3004 left alone), signed in as the QA admin. **No console
errors and no page errors** on any of them.

| Shot | What it shows |
| --- | --- |
| `settings-pricing-tab.png` | Both rows at the foot of the Pricing tab: **Runner commission `10%`** and **Runner commission cap (per trip) `₦200`** — rendered as a percentage and a naira amount, not raw JSON, and correctly **not** badged `Public`. |
| `edit-runner-commission.png` | The editor: title, the full description from the migration, the key, `Current value 10%`, a `%`-suffixed input, and the consequence line — *"Every rider without an override and without a plan starts keeping 90% of their fee, on their very next delivery…"* |
| `edit-runner-commission-zero.png` | Typing `0`: *"No commission is taken, and the rider app shows no sign that commission exists — no line on the offer card, no ledger row, no badge. This is how the platform ships until you decide otherwise."* The most important sentence on the page, and the one I most wanted to see rendered rather than inferred. |
| `edit-commission-cap.png` | The cap editor at `₦500`: `Saves as ₦500` (the kobo↔naira conversion) and *"Errand never takes more than ₦500 from one trip… at 10% it is what turns a 10 km run from a ₦900 deduction into a ₦500 one."* |

Nothing was saved — the values on the live database are still `10.0` and `20000`, checked
afterwards. The ₦ glyph renders in all four, which is the `latin-ext` subset doing its job.

One cosmetic note I left alone: both descriptions use `--` rather than an em dash, because they
are written in a migration file and the neighbouring pricing keys (Nkiru's `pricing.rain_active`,
visible in the same screenshot) do the same. Matching the sibling key beat matching the prose
style, and changing it now would put the file and the database out of step for a hyphen.

### Rebuild order, audited

The contract's new note about seam 6 (`dispatch__plan_boost` implemented at a *lower* number than
its stub, so an unguarded `create or replace` higher up silently reverts it on a rebuild) is a
trap worth checking for rather than assuming away, so I checked mine. Every object this slice
owns, and the last migration that defines it:

| Object | Defined in |
| --- | --- |
| `runner_pending_offers`, `runner_active_delivery` | `20260909000001`, then `20260911000003` ✓ |
| `settle__runner_commission` | `20260911000001` (stub), then `20260911000003` ✓ |
| `runner_commission_resolve`, `runner__commission_on`, `runner__commission_amount`, `runner_trip_earnings`, `runner_commission_preview` | `20260911000003` only |

Mine is always last, so a replay from scratch produces the same schema as the live database.
The one way that stops being true is Kelechi recreating either view in `000008` from the
`20260909000001` definition — which would drop the disclosure on a rebuild **and** on the live
database. Flagged to him in `07-REQUESTS.md` in bold.

---

## Checklist

- [x] Migration applies cleanly with `supabase db push --linked`; recorded as `20260911000003`
- [x] `pnpm db:types` regenerated and committed — **+88 lines, 0 deletions**, no `storage`-schema
      churn (the PATH CLI, 2.116.0, matches the committed file — see Obiora's finding)
- [x] `pnpm typecheck` — **9 successful, 9 total**
- [ ] `pnpm lint` — **cannot be ticked honestly.** `@errand/ui` has a `lint` script and no eslint
      installed, identically on `main`; it is pre-existing and nobody's slice. **The package I
      touched, `@errand/admin-web`, lints clean: "No ESLint warnings or errors."** `prettier
      --check` on `scripts/seed-demo.mjs` also fails on `main` (long lines, deliberate) — I
      confirmed that by stashing my changes and re-running.
- [x] Every new RPC `security definer`, `set search_path`, resolves the caller or guards
      self-or-admin, and revoked from `anon`
- [x] Audit action `commission.charged` on every deduction — four rows for four charged trips,
      none for the exempt trip. (Written by Obiora's `runner_confirm_delivery`, which already
      gates on `v_comm > 0`; my seam is `stable` and deliberately writes nothing.)
- [x] `order_settlement_check` passes — 214 delivered orders, 214 balanced, 0 unbalanced
- [x] Seeded demo runners in all three states: 8 default, Chisom Mbah on a 5% override capped
      ₦100, Uchenna Nnaji exempt. In `scripts/seed-demo.mjs` (guarded on the columns existing) and
      applied to the live demo data.
- [x] Board entry current, push announced before and after
- [x] `08-FINDINGS.md` — eight entries
- [x] Screenshots — four, in `reports/chidi/`, with the console clean. **360px does not apply:**
      this slice ships no *runner* UI. The rider surfaces that render the commission line are
      Kelechi's `000008`; what I built is the data behind them, and `07-REQUESTS.md` tells him
      exactly which columns to render and which one not to. The admin settings rows are the only
      pixels I own and they are captured at desktop width, where that page lives.

### No new tables

Nothing in this slice creates a table, so there is no new RLS to write. The six `commission_*`
columns live on `runners`, which already has RLS enabled with real policies (self-read,
admin-all), and I additionally revoked column-level UPDATE on all six from `anon` and
`authenticated`.

---

## What I did not do, and why

**I did not write `admin_set_runner_commission`.** Every mutation has to be an audited admin RPC
(non-negotiable #3) and the admin control surface is Uche's slice — putting the RPC in my
migration and the page in his splits one feature across two owners. The columns, the resolver and
the reads are all in place; the RPC is half an hour whenever he wants it, and I have offered to
ship it in `07-REQUESTS.md`.

**I did not touch `runner_confirm_delivery`.** ADR-003, and it did not need touching: Obiora's
call site already clamps the seam's answer to `[0, runner_fee]`, already writes the
`runner_commission` ledger row, already gates the audit row on a non-zero commission, and already
writes the "less Errand commission" wallet note. Replacing the seam's body was the whole of the
integration.

**I did not redefine `earnings_kobo`.** It is the gross and three surfaces read it. Changing what
an existing column means quietly is how two screens end up showing different money; `payout_kobo`
sits next to it instead. The clean fix needs `runner_order_brief` dropped and recreated, which
takes both rider views with it — written up in `08-FINDINGS.md` as a thing to do **after** the UI
has moved.

**I did not set the rate to 0.** The contract says `10.0` and that is what shipped. Whether Errand
charges at launch is the platform owner's call, and the machinery is built so that call is one
settings change with no code behind it.

---

## One thing the reviewer should know

The migration's objects went live a few minutes before the formal `supabase db push` recorded the
version. I was proving the file against the shared schema the way Nkiru documented — `db query
--linked` with an explicit `begin; … rollback;` — and the harness I built around it committed the
migration block instead of rolling it back. The queue was open (`000001` and `000002` both
pushed, mine next), so nothing jumped the queue and nothing was applied out of order, but the
board announcement and the push followed the schema change rather than preceding it by the few
minutes they should have.

I announced it on `05-BOARD.md` the moment I noticed, before doing anything else, and ran the
formal `db push` immediately afterwards so the repo and
`supabase_migrations.schema_migrations` agree. Every statement in the file is idempotent
(`create or replace`, `add column if not exists`, `insert … on conflict do nothing`), which is why
the re-apply was clean. Saying it here because an accurate hand-over is worth more than a tidy
one, and because the lesson generalises: when you concatenate a migration onto a test script,
the `rollback` has to be the last statement in the **combined** file, not the last statement in
the one you were thinking about.
