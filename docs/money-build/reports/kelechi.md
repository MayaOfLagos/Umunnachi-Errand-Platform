# Kelechi — runner money surfaces

**Branch** `money/kelechi` · **Migration** `20260911000008_runner_money_surfaces.sql` —
written, dry-run green (13/13), **not pushed: blocked on `000007` reaching `main`.**

The rule the slice turns on: *a rider who sees the deduction trusts it; a rider who discovers it
with a calculator never trusts you again.*

---

## 1. State of the slice

| | |
| --- | --- |
| Migration written | yes — `20260911000008`, 13/13 assertions under `scripts/qa/runner-money-surfaces.test.sql` |
| Migration pushed | **no** — `db push` refuses on `20260911000007`, applied to the database and not on `main` |
| `pnpm db:types` regenerated | not yet — nothing to regenerate from until the push lands |
| UI built against real data | yes, every screen, no stubs and no placeholder arrays |
| `pnpm --filter runner-pwa build` | clean, 23 routes |
| `typecheck` | clean |
| `lint` / `prettier` | clean on everything I touched (one pre-existing warning in `hero-card.tsx`, not mine) |
| Screenshots | 320 / 360 / 430, plus 360 dark and four drawers, in `reports/kelechi/` |
| `oso-check.mjs` | 11 assertions fail, **identically on `main`** — see §7 |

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

The delivery-completion toast was already correct: `runner_confirm_delivery` returns
`earnings_kobo = net_fee + tip`.

**`earnings_kobo` itself is untouched everywhere.** Chidi offered to redefine it on
`runner_order_brief` once the UI had moved; I asked him in `07-REQUESTS.md` not to. His own argument
is why: two surfaces showing different money is the failure, and the column currently means the same
thing on all four views that carry it. Redefining three and leaving one is worse than leaving all
four. If the gross should disappear from rider surfaces entirely, that is one migration touching all
four in one commit.

For a **delivered** trip the commission is read from `platform_ledger`, not recomputed from today's
rate. A trip settled last month at 0% must not redraw itself at 10% because the platform default
changed since. On the seeded data that means every historical trip shows `payout == gross`, which is
exactly what those riders were actually paid.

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

Before Accept can be tapped. `reports/kelechi/offer-360.png`, and 320 and 430 beside it.

- **`show_commission` is the only thing consulted.** Not `commission_kobo === 0` — Chidi was right
  that the two drift, and there is already a case where they do: an exempt rider and a rider on a
  plan with a ₦0 cap both compute to zero and mean different things. Where the flag is false the
  block renders **nothing**: no line, no badge, no "0%", no empty well.
- **Tips are named wherever one exists**, in full: *"Includes a ₦200 tip. Tips are yours in full —
  Errand never takes a share."*
- **The cap sentence** fires the moment it bites: *"Errand's share was capped at ₦200 — the cap
  saved you ₦700 on this one"*, from `commission_capped` and `uncapped_kobo`. The offer page makes
  one extra `runner_trip_earnings` call for that number; Chidi's line, and it is the best copy in
  the slice.

### Wallet

Three "Paid to you" rows (week / month / all-time) on real credits, then **This month** split into
delivery fees, Errand's share **named on its own row**, tips with a "100% yours" pill, and what was
paid. The footer carries the cap promise: *"Errand never takes more than ₦200 from one trip."* Under
it, a row through to the plan screen showing the rider's actual rate.

The commission total cannot come from the wallet: `platform_ledger` is admin-only by RLS, which is
correct. `runner_earnings_summary()` is the definer read that gives a rider their own rows and
nothing else.

### Plan

`runner_plan_state()`, one round trip. Amaka's `notice` is rendered **as written**, and the date comes
from `period_kind` / `period_at`, never `current_period_end` — the vendor app shipped a release
telling a cancelled vendor their features ran until a date that had stopped meaning anything.

**Every feature line comes off `subscription_plans.features`.** There is no list typed into the
component. Amaka's audience audit found the admin dialog holding a hardcoded vendor list that would
have silently stripped `instant_payout` and `surge_access` from Runner Pro on save; a hardcoded list
on the rider's side fails the same way in reverse.

Subscribe / change / cancel are drawers. A paid plan hands off to `billing-checkout`; a ₦0 plan
applies immediately; a downgrade while a paid period is still running reads `scheduled: true` and
`effective_at` from the response and says so rather than claiming it happened.

### The break-even

> *"You did 39 trips in the last 30 days. On Runner Plus you would have kept ₦1,640 more."*

`runner_plan_breakeven()` walks the rider's **real delivered orders one at a time** through
`runner__commission_amount(fee, pct, cap)` — the same function settlement uses — under every plan's
own percentage and cap, and differences the totals. Not `trips × average fee × rate difference`: the
cap binds on a long trip under one plan and not the other, and a number a rider can disprove with
their own trip list is worse than no number.

No history → `has_history: false` and the screen says so in words.

**On the seeded data it tells the rider holding Runner Plus that the free plan would have left them
₦445 better off**, and the screen says exactly that. A break-even that can only ever recommend an
upgrade is an advert.

### Score

Five components with their own working (`label`, `points`/`weight`, a neutral track), the **effective**
grade, the next grade and what reaches it, and the count of quick declines that cost nothing.

The grace notice says both halves, because `runner__grade_floor` floors on **either** condition:

> *"New riders are treated as Silver at dispatch until 3 Aug 2026, and until you have done 20 trips —
> you have 3, so 17 to go. After that your own grade takes over."*

`score_breakdown` cannot supply the date (`score.new_runner_grace_days` is not a public setting), so
`runner_score_state()` returns `grace.ends_at`, `by_window`, `by_trips` and `trips_to_go` alongside
Ngozi's breakdown. It also sidesteps a real bug: the stored `grade_floor.reason` is mojibaked on the
live database — see `08-FINDINGS.md`.

### Debt

Hidden **entirely** at zero: no card on the wallet, no row in Account, and `/debt` redirects to the
wallet. Balance, Emeka's `headline` as written, the four movements, the ledger, and a repayment
drawer built on `max_repayable_kobo` and `repay_blocked_reason` so there is no arithmetic in the
client. The only red on the screen is the ceiling, where it is load-bearing.

### Payouts

Standard vs instant, the fee **and the total leaving the wallet** on screen before confirming, and
the chooser never defaults to the one that costs money. The chooser only appears when instant is
genuinely available; otherwise a line says what it would take. `runner_request_payout` resolves the
fee from the plan **inside the function** and ignores anything a client sends.

---

## 4. The migration

`20260911000008_runner_money_surfaces.sql`. It adds no lever and moves no money that was not already
moving.

- `payouts.instant_enabled` (contract §6, my one key) with its `key-meta.ts` entry.
- `payouts.speed` + `payouts.fee_kobo`, defaulted so all 21 existing payouts still read as the free
  standard payout they were.
- Four rider views gain columns — **nothing is redefined**: `runner_trips`
  (`runner_fee_kobo`, `commission_kobo`, `payout_kobo`, `show_commission`), `runner_today`
  (`commission_today_kobo`, `paid_today_kobo`, week equivalents, `debt_kobo`, `score`, `grade`,
  `effective_grade`), `runner_payouts` (`speed`, `fee_kobo`), and one extra `case` branch in
  `runner_wallet_ledger` so a payout fee reads "Instant payout fee" rather than "Spend".
- `runner_earnings_summary()`, `runner_plan_breakeven()`, `runner_score_state()`,
  `runner_payout_options()` — all `security definer`, `set search_path`, resolving the caller via
  `runner__whose`, revoked from `anon`, granted to `authenticated`.
- `runner_request_payout(bigint, uuid, text)`, replacing the two-argument version, which is
  **dropped** rather than left beside it: two overloads differing only by a defaulted argument make
  every two-argument call ambiguous and PostgREST would pick one by luck. The runner PWA is the only
  caller and moves in the same commit.

One trap worth repeating: **a `security_invoker` view does not launder function `EXECUTE`.** My first
draft of `runner_trips` called `runner__commission_on`, which `authenticated` cannot run — every
rider would have got a permission error on their own trip list. Check 3 of the test file greps the
live view definition and fails if a `runner__` helper reappears in either rider view.

### Proof

```
node scripts/qa/migration-dry-run.mjs \
  supabase/migrations/20260911000008_runner_money_surfaces.sql \
  scripts/qa/runner-money-surfaces.test.sql
→ ran clean and rolled back · 13 rows · 13 PASS
```

Every rider-facing check runs as a real rider through `request.jwt.claims`, not as the superuser the
Management API connects with, so RLS and the grants are actually exercised. Real numbers from the run:

| Check | Result |
| --- | --- |
| The split adds up in all five windows | fee − commission + tips = payout, `bool_and` true |
| Trips payout never above the gross | 52 rows, 51 delivered, 0 above gross, 0 mismatched |
| Break-even on the demo rider | 39 trips; free 0, Plus −₦235, Pro −₦1,470; `best` null |
| Break-even on the Plus rider | `best` = free, **+₦445** |
| New-rider grace | stored `bronze`, effective `silver`, `ends_at` set, 17 trips to go |
| Pro rider | `show_commission` false, instant fee ₦0 |
| Plus rider | instant available, fee ₦5,000 kobo (₦50) — from the plan, not the client |

---

## 5. Why it is not pushed

```
$ npx supabase db push --linked --dry-run
LegacyDbPushMissingLocalError: Remote migration versions not found in local migrations directory.
  suggestion: supabase migration repair --status reverted 20260911000007
```

`20260911000007` **is applied** — probed, not taken from the board: `supabase_migrations.schema_migrations`
has the row, `platform_ledger` carries Uche's 30 subscription rows, `admin_%runner%` resolves to 15
functions. It is not in `supabase/migrations/` on `main`, which is the half that blocks me. Same
shape as the one Emeka hit against `000004`.

**I have not run the suggested `migration repair` and will not** — it would mark an applied migration
as reverted in the shared history table. **Merge `money/uche`'s `d593ebe` and I push immediately**,
regenerate types, and re-shoot the four screens that need it.

### What that leaves unproven, honestly

Four things are built and cannot yet be shown working against the database:

- the wallet's fee / commission / tips split,
- the score screen,
- the break-even card,
- the instant-payout chooser.

**All four degrade to a sentence saying they are not switched on yet**, never to a fabricated figure
— `reports/kelechi/score-360.png` is what that looks like. Everything else on every screen is live
data today.

---

## 6. Evidence

`docs/money-build/reports/kelechi/` — ten routes at **320**, **360** and **430**, 360 in dark, and
four drawers. Every capture reports zero horizontal overflow and no console errors at every width.
The drawer captures also assert one `[role="dialog"]`, bottom-anchored.

Worth opening: `offer-360.png` (the disclosure), `debt-360.png`, `plan-360.png`,
`wallet-360.png`, `drawer-repay-360.png`, `plan-360-dark.png`.

Two things the pictures changed:

- The plan screen had **three** loud things — the amber hero and two amber tier buttons. Every tier
  button is quiet now, and the current plan is marked by a stronger hairline and a dark pill rather
  than an amber ring (`--signal` is "never a card border", §4).
- A rider with no subscription was being offered "Move to Runner" — the terms they are already on.
  The free tier now reads as theirs when their resolved rate **and** cap genuinely match it, compared
  against the rate they actually pay so it cannot claim a plan for someone the platform default has
  moved away from.

---

## 7. `oso-check.mjs` — 11 failures, and none of them mine

Run against a dev server on 3907: **11 assertions fail.** They fail identically on `main`, and
`git diff main...HEAD` proves my branch touches none of the files they read — `globals.css`,
`app/kit/`, `surface.tsx`, `primary-action.tsx`, `hero-card.tsx`, `stat-card.tsx`, `components/ui/`.
The only Ọsọ component I changed is `list-card.tsx`, and the change is deleting one icon branch.

Two causes, both written up in `08-FINDINGS.md`:

1. **The §7 nav block has never run.** The harness builds an anonymous browser context, so `/` is the
   login page and all twelve nav assertions are skipped behind `if (nav)`. Give it a session and it
   throws instead: it reads `span[aria-hidden]`, which does not exist in the shipped v3 nav.
2. **Nine assertions encode the design before the third pass** — 18px radius, no border on a light
   card, `--road` = `#F2F3F5`. Ọsọ v3 ships 16px, a 1px ring *plus* a tight shadow, `#f7f9fb`. The
   design doc itself gives both answers in the same section; the code follows the prose, the harness
   follows the tables.

I added a `--state` flag locally to prove (1) and then **reverted it**. Fixing a shared gate an hour
before six slices merge is not a change to make unilaterally, and updating the stale numbers is a
call for whoever owns the design system.

**What does pass:** every StatCard is full width below `sm`, a StatCard forced into `grid-cols-2` is
still full width, every tap target clears 48px, every input is ≥16px and ≥52px tall, and there is no
horizontal scroll — in both themes. My own sweep adds the same overflow check on all ten real routes
at three widths.

---

## 8. The checklist, honestly

- [x] Offer card discloses the commission before acceptance, zero-rate genuinely invisible
- [x] Wallet: fee / commission / tips, commission plainly named
- [x] Plan: three tiers, subscribe / change / cancel in drawers, real break-even
- [x] Score: five components, grade, next grade, grace notice with an end date
- [x] Debt: balance, ledger, repayment drawer, hidden at zero
- [x] Payout: instant vs next-day, fee disclosed pre-confirm
- [x] `loading.tsx` for every new route, shaped like the real page
- [x] Ọsọ v3 components, `react-hot-toast`, lucide only, no emoji
- [x] Screenshots at 360, 320 and 430 — and looked at
- [x] `build` clean, `typecheck` clean, `prettier` clean on what I touched
- [ ] **Migration pushed** — blocked on `000007` reaching `main`
- [ ] **`pnpm db:types` regenerated** — nothing to regenerate from until then
- [ ] **`oso-check.mjs` all green** — 11 pre-existing failures, §7 above
- [x] `08-FINDINGS.md` — eight entries
- [x] `07-REQUESTS.md` — answered Chidi, Emeka, Ngozi and Amaka; one open ask to the supervisor
- [x] `05-BOARD.md` current

`packages/ui` still cannot lint and `prettier --check scripts/seed-demo.mjs` still fails, both on
`main` as well. Not mine, not ticked.

---

## 9. Two things to know before touching this again

**The typing shim is temporary and is not a stub.** `src/lib/money-rpc.ts` exists because
`packages/db-types` is generated from the live database and cannot know about a function that has not
been pushed. The calls are real. Delete the file after the push and the regeneration; every call site
keeps working, because the return type is the same `Json` the generated signature gives back.

**`show_commission` is the whole of "zero is invisible".** If you find yourself writing
`commission_kobo === 0` anywhere on a rider surface, stop. The flag knows the difference between "no
deduction" and "no deduction this time"; the arithmetic does not.
