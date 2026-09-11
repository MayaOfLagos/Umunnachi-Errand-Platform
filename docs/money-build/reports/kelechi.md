# Kelechi — runner money surfaces

**Branch** `money/kelechi` · **Migration** `20260911000008_runner_money_surfaces.sql` —
**applied to the shared database**, not yet on `main`. Merge it ahead of the rest of the slice.

The rule the slice turns on: *a rider who sees the deduction trusts it; a rider who discovers it
with a calculator never trusts you again.*

---

## 1. State

| | |
| --- | --- |
| Migration applied | **yes**, 11 Sep, via `db push --linked --include-all` (see §5) |
| Migration on `main` | **no** — merge it ahead of the rest of my slice |
| `pnpm db:types` | regenerated and committed; the typing shim is deleted |
| `pnpm typecheck` | **9 of 9 packages** |
| `pnpm --filter runner-pwa build` | clean, 23 routes |
| `prettier --check` | clean on everything I touched |
| `lint` | clean; one pre-existing warning in `hero-card.tsx` (`_href` unused), not mine |
| `order_settlement_check` | **316 of 316 delivered orders pass**, 0 raised, 0 skipped |
| `view-execute-privileges.sql` | zero rows — all four replaced views clean |
| Money path proven end to end | yes — instant payout, through the browser, rows in §6 |
| Migration re-run | changes nothing (§6) |
| Screenshots | 320 / 360 / 430, 360 dark, five drawers, two other riders — `reports/kelechi/` |
| `oso-check.mjs` | 11 assertions fail, **identically on `main`** — §8 |

---

## 2. The bug I was sent to fix

`runner_order_brief.earnings_kobo` is `delivery_fee_kobo + tip_kobo` — the gross. Chidi found it and
flagged three surfaces. I found **four**, and a fifth on a different view:

| Surface | Was | Now |
| --- | --- | --- |
| Offer takeover | `offer.earnings_kobo` | `payout_kobo` + the disclosure block |
| Active delivery card (Today) | `delivery.earnings_kobo` | `payout_kobo`, with fee and commission as their own rows |
| Delivery step machine | `delivery.earnings_kobo` | `payout_kobo` + the disclosure block |
| **Trips list** | `runner_trips.earnings_kobo` | the settled `payout_kobo` (new column) |
| **Today's "Earned" tile** | `runner_today.earnings_today_kobo`, summed off `orders` | `paid_today_kobo` (new column) |

The delivery-completion toast was already right: `runner_confirm_delivery` returns
`earnings_kobo = net_fee + tip`.

**`earnings_kobo` itself is untouched everywhere.** Chidi offered to redefine it on
`runner_order_brief` once the UI had moved; I asked him in `07-REQUESTS.md` not to, using his own
argument: two surfaces showing different money is the failure, and the column currently means the
same thing on all four views that carry it. Redefining three and leaving one is worse than leaving
all four. If the gross should disappear from rider surfaces entirely, that is one migration touching
all four in one commit.

For a **delivered** trip the commission is read from `platform_ledger`, never recomputed from
today's rate. A trip settled last month at 0% must not redraw itself at 10% because an admin changed
the platform default since — a rider who screenshots their trip list would otherwise be holding
proof that Errand changes numbers after the fact.

---

## 3. What is on each screen

### The offer card — the highest-stakes screen in the build

```
You'll earn
₦810
┌──────────────────────────┐
│ Delivery fee        ₦900 │
│ Errand 10%          −₦90 │
└──────────────────────────┘
```

Before Accept can be tapped. `reports/kelechi/offer-360.png`, plus 320 and 430.

- **`show_commission` is the only thing consulted.** Not `commission_kobo === 0` — Chidi was right
  that the two drift, and there is already a case where they do: an exempt rider and a rider on a
  plan with a ₦0 cap both compute to zero and mean different things. Where the flag is false the
  block renders **nothing**: no line, no badge, no "0%", no empty well. Proven visually on a Runner
  Pro rider — `delivery-360-pro.png` shows "You'll earn ₦1,100" and no commission anywhere.
- **Tips are named wherever one exists**: *"Includes a ₦200 tip. Tips are yours in full — Errand
  never takes a share."*
- **The cap sentence** fires only when the cap actually bit: *"Errand's share was capped at ₦200 —
  the cap saved you ₦700 on this one"*, gated on `commission_capped`, with `uncapped_kobo` from one
  extra `runner_trip_earnings` call on the offer page. Chidi's line. Today it never fires — see §4.

### Wallet

Three "Paid to you" rows (week / month / all-time) on real credits, then **This month** split into
delivery fees, Errand's share **named on its own row**, tips with a "100% yours" pill, and what was
paid. `wallet-split-360.png` is the crop:

```
Delivery fees                    ₦13,100
Errand 10%  (i)                       ₦0
Tips  [100% yours]                ₦2,000
Paid to you                      ₦15,100
14 trips · Nothing has been taken from your fees this month.
```

The commission total cannot come from the wallet: `platform_ledger` is admin-only by RLS, which is
correct. `runner_earnings_summary()` is the definer read that gives a rider their own rows and
nothing else. A debt card sits above it, rendered only when the balance is non-zero.

### Plan

`runner_plan_state()`, one round trip. Amaka's `notice` is rendered **as written**, and the date
comes from `period_kind` / `period_at`, never `current_period_end` — the vendor app shipped a release
telling a cancelled vendor their features ran until a date that had stopped meaning anything. I print
no date of my own underneath, because every status that still has one already says it inside `body`.

**Every feature line comes off `subscription_plans.features`.** No list is typed into the component.
Amaka's audience audit found the admin dialog holding a hardcoded vendor list that would have
silently stripped `instant_payout` and `surge_access` from Runner Pro on save; a hardcoded list on
the rider's side fails the same way in reverse.

Subscribe / change / cancel are drawers. A paid plan hands off to `billing-checkout` with
`{ plan_id }`; a ₦0 plan applies immediately; a downgrade while a paid period is still running reads
`scheduled: true` and `effective_at` and says so rather than claiming it happened. `/plan/return`
verifies the Paystack reference through `billing-verify`, which is idempotent with the webhook.

### The break-even

> *"You did 39 trips in the last 30 days. No other plan would have left you better off on those
> trips."* — with Runner Plus **₦235 worse** and Runner Pro **₦1,470 worse**, on the demo rider's
> real history. `plan-360.png`.

`runner_plan_breakeven()` walks the rider's real delivered orders **one at a time** through
`runner__commission_amount(fee, pct, cap)` — the same function settlement uses — under every plan's
own percentage and cap, then differences the totals. Not `trips × average fee × rate difference`: the
cap binds on a long trip under one plan and not the other, and a number a rider can disprove from
their own trip list is worse than no number at all.

No history → `has_history: false` and the screen says so in words.

**It is allowed to lose the sale.** For the rider holding Runner Plus it returns
`best = runner_free, delta = +₦445` and the screen says the free plan would have left them better
off. A break-even that can only ever recommend an upgrade is an advert.

### Score

`score-360.png`. Five components with their working, the **effective** grade, the next grade and what
reaches it:

```
Score · last 30 days   90     Gold · 40 trips in the window
Answering offers         24.4 / 25   40 of 41 offers accepted
Finishing what you accept  25 / 25   40 of 40 accepted jobs finished
Arriving on time           15 / 20   30 of 40 delivered by the time you quoted
What customers say       17.8 / 20   4.55 stars from 22 ratings
How much you ride           8 / 10   40 trips in the last 30 days

5 quick declines with a reason did not count against you.
Platinum — you need 10 more trips in the window.
```

The grace notice says **both halves**, because `runner__grade_floor` floors on *either* condition:

> *"New riders are treated as Silver at dispatch until 3 Aug 2026, and until you have done 20 trips —
> you have 3, so 17 to go. After that your own grade takes over."*

`score_breakdown` cannot supply the date (`score.new_runner_grace_days` is not a public setting), so
`runner_score_state()` returns `grace.ends_at`, `by_window`, `by_trips` and `trips_to_go` alongside
Ngozi's breakdown. It also sidesteps a real bug: the stored `grade_floor.reason` is mojibaked on the
live database — `08-FINDINGS.md`.

### Debt

`debt-360.png`. Hidden **entirely** at zero: no card on the wallet, no row in Account, and `/debt`
redirects to the wallet. Balance, Emeka's `headline` as written, the four movements, the ledger, and
a repayment drawer built on `max_repayable_kobo` and `repay_blocked_reason` so there is no arithmetic
in the client. The only red is the ceiling, where it is load-bearing.

### Payouts

`drawer-payout-instant-360.png`. Standard vs instant, the fee **and the total leaving the wallet**
on screen, and — because the drawer body scrolls on a 360×900 screen — **the arithmetic is also on
the button the rider presses**: *"Yes — send ₦1,000, pay the ₦50 fee"*. The chooser never defaults
to the paid option and only appears when instant is genuinely available; otherwise a line says what
it would take. `runner_request_payout` resolves the fee from the plan **inside the function** and
ignores anything a client sends.

---

## 4. One change of direction, from the supervisor

**The ₦200 cap has never bound.** It bites above a ₦2,000 delivery fee and the best-paid trip Errand
has ever delivered paid ₦1,300, so every rider is on a flat 10% and the cap has never saved anybody
a naira. Four lines of copy changed:

- The wallet footer states what actually happened — *"Errand's share was 10% of each delivery fee"*,
  or *"Nothing has been taken from your fees this month"* when the figure is ₦0 — instead of the cap
  promise.
- The plan hero states the cap as part of the rate's **terms**: *"Of the delivery fee only — never a
  tip — and capped at ₦200 a trip"*, rather than as a saving.
- The tier cards keep *"10%, max ₦200 a trip"*, which is a statement of terms and belongs there.
- The offer card keeps *"the cap saved you ₦700 on this one"*, because it is gated on
  `commission_capped` and therefore appears only when it is true — which today is never.

Written up in `08-FINDINGS.md`, along with a correction to my own earlier note about the cap.

---

## 5. The migration, and the two ways the push failed first

`20260911000008_runner_money_surfaces.sql`. It adds no lever and moves no money that was not already
moving.

- `payouts.instant_enabled` (contract §6, my one key) with its `key-meta.ts` entry.
- `payouts.speed` + `payouts.fee_kobo`, defaulted so all 21 existing payouts still read as the free
  standard payout they were.
- Four rider views gain columns — **nothing is redefined**: `runner_trips`, `runner_today`,
  `runner_payouts`, and one extra `case` branch in `runner_wallet_ledger` so a payout fee reads
  "Instant payout fee" rather than "Spend".
- `runner_earnings_summary()`, `runner_plan_breakeven()`, `runner_score_state()`,
  `runner_payout_options()` — `security definer`, `set search_path`, caller resolved via
  `runner__whose`, revoked from `anon`, granted to `authenticated`. They take
  `_runner_id uuid default null`, so with Amaka's `000009` in front of them **Uche's admin pages can
  call all four for any rider** without me building anything else.
- `runner_request_payout(bigint, uuid, text)` replacing the two-argument version, which is
  **dropped** — two overloads differing only by a defaulted argument make every existing call
  ambiguous and PostgREST resolves it by luck.

### Attempt 1 — `type "geometry" does not exist`

`create or replace view public.runner_today` carried `st_y(ll.location::geometry)`, copied out of
`pg_get_viewdef`. **That applies cleanly under `migration-dry-run.mjs` and fails under `db push`**:
the harness inherits `extra_search_path = ["public", "extensions"]` and the pusher does not. Nothing
was written — I probed for all five objects and the registration row afterwards, and the whole file
had rolled back. Fixed with `extensions.st_y(ll.location::extensions.geometry)` and re-proven.

This is the second thing a dry run cannot tell you, beside Obiora's "a view does not launder function
EXECUTE". Both are in `08-FINDINGS.md` with the suggested two lines for `03-GUIDELINES.md`.

### Attempt 2 — `000009` landed above me

Amaka's access fix went onto the shared database while I was fixing the geometry call, so
`db push` refused with `LegacyDbPushMissingLocalError`. I did **not** run the `migration repair
--status reverted` the CLI suggests. Once `000009` reached `main` I merged and pushed with
`--include-all`, which the CLI itself asks for when a local migration sorts below the remote head.

**Why `--include-all` was safe here, checked rather than assumed:** `000009` touches `runner__whose`
and rebuilds `runner_billing_state`; `000008` touches `runner_today`, `runner_trips`,
`runner_payouts`, `runner_wallet_ledger`, the `payouts` table and five new functions. No object is in
both, so applying mine second overwrites nothing of hers.

### Proof

```
node scripts/qa/migration-dry-run.mjs \
  supabase/migrations/20260911000008_runner_money_surfaces.sql \
  scripts/qa/runner-money-surfaces.test.sql
→ ran clean and rolled back · 13 of 13 PASS
```

Every rider-facing check runs as a real rider through `request.jwt.claims`, not as the superuser the
Management API connects with, so RLS and the EXECUTE grants are actually exercised. That matters:
**my first draft of `runner_trips` called `runner__commission_on`**, which `authenticated` cannot
run — every rider would have had a permission error on their own trip list. Check 3 greps the live
view definition for `runner__` and fails if one reappears.

| Check | Result |
| --- | --- |
| The split adds up in all five windows | fee − commission + tips = payout, `bool_and` true |
| Trips payout never above the gross | 52 rows, 51 delivered, 0 above gross, 0 mismatched |
| Break-even, demo rider | 39 trips; free 0, Plus −₦235, Pro −₦1,470; `best` null |
| Break-even, Plus rider | `best` = free, **+₦445** |
| New-rider grace | stored `bronze`, effective `silver`, `ends_at` set, 17 trips to go |
| Pro rider | `show_commission` false, instant fee ₦0 |
| Plus rider | instant available, fee 5000 kobo — from the plan, not the client |

---

## 6. The money path, end to end and then again

Driven through the browser as Emeka Ude (Runner Plus), not through a service-role query —
`.qa/kelechi/instant-payout.mjs`.

**What the rider saw before confirming**, read off the live DOM:

```
How fast: Same day / Free · Instant / ₦50 fee
Goes to your bank        ₦1,000
Instant payout fee         −₦50
Comes out of your wallet ₦1,050
[ Yes — send ₦1,000, pay the ₦50 fee ]
```

**What it wrote:**

```
payouts          amount_kobo 100000 · speed instant · fee_kobo 5000 · status pending
wallet_tx        payout '-' 100000 → balance_after 1,380,000
                   idempotency_key payout-request:d1bbcc3d-…
wallet_tx        spend  '-'   5000 → balance_after 1,375,000  note "Instant payout fee"
                   idempotency_key payout-fee:d1bbcc3d-…
platform_ledger  runner_payout_fee  +5000
                   idempotency_key platform:runner_payout_fee:d1bbcc3d-…
runner_audit_log payout.instant  { amount_kobo 100000, speed instant, fee_kobo 5000, … }
```

Two rows in two ledgers, exactly as contract §3.1 does it for commission: the rider's wallet loses
the fee and Errand records earning it, through `record_platform_ledger`, which is the only writer of
`platform_ledger`.

**Run twice.** The migration re-applied against the live database changes nothing — every count is
identical afterwards: 1 fee ledger row, 1 fee wallet row, 1 instant payout, 21 free standard payouts,
1 setting row, 4 new `runner_trips` columns. It is `create or replace` + `add column if not exists`
+ `on conflict do nothing` throughout.

**`order_settlement_check`: 316 of 316 delivered orders pass.** 0 raised, 0 skipped. Nothing in this
slice touches settlement, and that is the evidence.

**`scripts/qa/view-execute-privileges.sql` returns zero rows** against the applied schema. That is
the shared check the supervisor landed for the trap that bit this build four times in one day, and
it is the one my first draft of `runner_trips` would have failed — it called `runner__commission_on`,
which `authenticated` cannot execute, so every rider would have hit "permission denied" on their own
trip list. All four views this slice replaces pass it.

---

## 7. Evidence

`docs/money-build/reports/kelechi/` — ten routes at **320**, **360** and **430**, 360 in dark, five
drawers, and three riders (the demo rider, a Runner Pro rider for the zero-rate case, a Runner Plus
rider for the instant-payout fee). Every capture reports zero horizontal overflow and no console
errors at every width; the drawer captures also assert one `[role="dialog"]`, bottom-anchored.

Worth opening: `offer-360.png`, `wallet-split-360.png`, `score-360.png`, `debt-360.png`,
`plan-360.png`, `drawer-payout-instant-360.png`, `delivery-360-pro.png` (the zero-rate case),
`plan-360-dark.png`.

What the pictures changed, which a typecheck could not have told me:

- The plan screen had **three** loud things — the amber hero and two amber tier buttons. Every tier
  button is quiet now, and the current plan is marked by a stronger hairline and a dark pill rather
  than an amber ring (`--signal` is "never a card border", §4).
- A rider with no subscription was offered "Move to Runner" — the terms they are already on. The free
  tier now reads as theirs when their resolved rate **and** cap genuinely match it.
- `You'll earn +₦810` lost its sign on all three earnings surfaces.
- `Errand 10%  −₦0` read as a bug. It is now a plain ₦0 with a footer that says nothing has been
  taken this month, which is the truth for every trip settled before commission went live.
- The delivery screen's address rode straight over its own label at 360px — `<Row>`'s value is
  `shrink-0` and does not wrap. Pre-existing; one block instead of a Row.
- The plan notice printed the renewal date twice in two formats.

---

## 8. `oso-check.mjs` — 11 failures, none of them mine

Run against a dev server: **11 assertions fail**, and they fail identically on `main`.
`git diff main...HEAD` shows my branch touches none of the files they read — `globals.css`,
`app/kit/`, `surface.tsx`, `primary-action.tsx`, `hero-card.tsx`, `stat-card.tsx`, `components/ui/`.
The only Ọsọ component I changed is `list-card.tsx`, where the change is deleting one icon branch.

Two causes, both in `08-FINDINGS.md`:

1. **The §7 nav block has never run.** The harness builds an anonymous context, so `/` is the login
   page and all twelve nav assertions skip behind `if (nav)`. Give it a session and it throws
   instead: it reads `span[aria-hidden]`, which does not exist in the shipped v3 nav.
2. **Nine assertions encode the design from before the third pass** — 18px radius, no border on a
   light card, `--road` `#F2F3F5`. Ọsọ v3 ships 16px, a 1px ring *plus* a tight shadow, `#f7f9fb`.
   `01-DESIGN.md` gives both answers in the same section; the code follows the prose, the harness
   follows the tables.

I added a `--state` flag locally to prove (1), then **reverted it**: changing a shared gate in the
middle of a merge window is not mine to do unilaterally, and updating the stale numbers is a call for
whoever owns the design system.

**What does pass:** every StatCard is full width below `sm`, a StatCard forced into `grid-cols-2` is
still full width, every tap target clears 48px, every input is ≥16px and ≥52px tall, and there is no
horizontal scroll — both themes. My own sweep adds the same overflow check on all ten real routes at
three widths, signed in.

---

## 9. The checklist, honestly

- [x] Offer card discloses the commission before acceptance; zero-rate genuinely invisible
- [x] Wallet: fee / commission / tips, commission plainly named
- [x] Plan: three tiers, subscribe / change / cancel in drawers, real break-even
- [x] Score: five components, grade, next grade, grace notice with an end date
- [x] Debt: balance, ledger, repayment drawer, hidden at zero
- [x] Payout: instant vs next-day, fee disclosed pre-confirm
- [x] `loading.tsx` for every new route, shaped like the real page
- [x] Ọsọ v3 components, `react-hot-toast`, lucide only, no emoji
- [x] Screenshots at 360, 320, 430 — and looked at
- [x] Migration applied; `pnpm db:types` regenerated and committed
- [x] `build` clean; `typecheck` 9/9; `prettier` clean on what I touched
- [x] `order_settlement_check` passes on all 316 delivered orders
- [x] Real seeded data on every surface — no stubs, no placeholder arrays
- [ ] **`oso-check.mjs` all green** — 11 pre-existing failures, §8
- [x] `08-FINDINGS.md` — ten entries
- [x] `07-REQUESTS.md` — answered Chidi, Emeka, Ngozi, Amaka; two asks resolved
- [x] `05-BOARD.md` current, with the push announced before and after

`packages/ui` still cannot lint and `prettier --check scripts/seed-demo.mjs` still fails, both on
`main` as well. Not mine, not ticked.

---

## 10. Three things to know before touching this again

**`show_commission` is the whole of "zero is invisible".** If you find yourself writing
`commission_kobo === 0` anywhere on a rider surface, stop. The flag knows the difference between "no
deduction" and "no deduction this time"; the arithmetic does not.

**The row-type intersections in `src/lib/money.ts` are deliberate, not left over.** They are the only
place the disclosure contract is written down in TypeScript, and they turn a column vanishing from a
regenerated `database.ts` into a compile error rather than an `undefined` rendered as a dash. The
typing shim that sat beside them is gone, as its own doc comment said it should be.

**One thing I did not build, and would.** `runner_today` now carries `debt_kobo`, `score` and
`effective_grade`, so a debt card on Today is ten lines away. I left it off: Today has exactly one
loud thing, and the moment a blocked rider needs to know is when they tap **Go online**, where
`runner_set_status` already raises `debt_ceiling` and the copy now says what to do about it.
Reasoning in `08-FINDINGS.md`; it is a judgement, and it should be someone's call once cash is
actually switched on.
