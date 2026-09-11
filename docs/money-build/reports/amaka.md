# Amaka — runner plans and entitlements

**Migrations `20260911000004_runner_plans.sql` and `20260911000009_runner_billing_access_fixup.sql`
— both applied, verified against the reseeded database, against Ngozi's `000006`, and (`000009`)
as the real Postgres roles rather than as a superuser.**

Vendors had a complete billing stack and runners had a wallet. This closes that gap, and it
closes it cheaply, because `subscription_plans` was never vendor-specific: its columns are
`code, name, price_kobo, interval, trial_days, features[], commission_pct`, and only
`vendor_subscriptions.vendor_id` ever bound a plan to a vendor. So this is an extension of the
vendor billing stack, not a second one — `billing_apply_payment`, `billing_expire_due` and the
grace ladder are all reused.

---

## 1. What is live

|                          |                                                                                                                                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Schema**               | `plan_audience` enum; `subscription_plans.audience` + `commission_max_kobo`, `payout_speed`, `payout_fee_kobo`, `dispatch_boost`; three seeded runner plans; `runner_subscriptions`, `runner_billing_overrides`, `runner_feature_overrides`, all with RLS                                               |
| **Read model**           | `runner__billing_state` (internal), `runner_billing_resolve` (contract §4, all 37 columns), `runner_entitlements`, `runner_has_feature`, `runner_plan_state()`, views `runner_billing_state` and `runner_subscription_history`                                                                          |
| **Seam 6**               | `dispatch__plan_boost`, clamped 0–2                                                                                                                                                                                                                                                                     |
| **Runner RPCs**          | `runner_subscribe_to_plan`, `runner_change_plan`, `runner_cancel_subscription`, `runner_plan_state` — all audited                                                                                                                                                                                       |
| **Extended, not forked** | `billing_apply_payment` (+`_runner_id`), `billing_expire_due` (runner loop), `admin_upsert_plan` (audience + four columns), `admin_subscription_plans` (five columns, both audiences counted), `billing__feature_keys` (audience parameter), `billing-checkout` / `billing-verify` / `paystack-webhook` |
| **Settings**             | `billing.runner_default_mode`, `billing.runner_grace_days`, `billing.runner_subscription_required`, plus `key-meta.ts` entries on the **Runner & cash** tab                                                                                                                                             |
| **QA**                   | `scripts/qa/runner-plans.test.sql` (11 sections, the acceptance suite) and `scripts/qa/runner-plans.mjs` (`pnpm plans:verify`, six standing checks)                                                                                                                                                     |

The three plans, exactly as contract §2.3 specifies:

| code          | price     | commission | cap  | payout   | payout fee | boost |
| ------------- | --------- | ---------- | ---- | -------- | ---------- | ----- |
| `runner_free` | ₦0        | 10%        | ₦200 | next day | —          | 0     |
| `runner_plus` | ₦2,000/mo | 5%         | ₦150 | same day | ₦50        | 1     |
| `runner_pro`  | ₦5,000/mo | 0%         | ₦0   | instant  | ₦0         | 2     |

---

## 2. The decision I got wrong, and how it was caught

`07-REQUESTS.md` carried an open question: Chidi's `runner_commission_resolve` is created in
`000003`, before my plan tables exist, so either he guards with `to_regclass` or I replace it.

**I claimed it**, on the argument that claiming it was the fail-safe branch — if we both acted,
mine would land last and be plan-aware anyway, so the only broken outcome was neither of us
acting, and claiming it removed that. I wrote the replacement, the log entry and the request
answer.

The argument was sound about a stub and wrong about his function, which is not one. By the time I
came to write it he had already pushed `000003`, and what he shipped reads both my tables through
guarded dynamic SQL **and carries a tier my migration knows nothing about** —
`runners.commission_pct`, `commission_max_kobo`, `commission_exempt`, with riders already seeded
onto them. `create or replace`-ing it would have deleted that tier, and the symptom would have
been a rider's rate quietly moving. No error, no log line, just a different number.

What caught it was reading the applied schema rather than the notes: `05-BOARD.md` still said
`000003` had not been pushed, and `migration list --linked` said it had.

**So the decision is reversed and Chidi owns the ladder.** `runner__billing_state` reads `fee_pct`,
`cap_kobo` and `fee_source` straight out of `runner_commission_resolve` instead of computing a
second one that has to agree. That is contract §4 read literally — _"runner_commission_resolve is
the single source of truth for the rate ... Amaka's runner_billing_resolve is the richer read
model"_ — and it is how I should have read it first. One ladder, read twice, plus the assertion
anyway. Reasoning in `06-LOG.md`; the general lesson is there too, because it generalises:
last-writer-wins is a safety property only while the thing you are overwriting is known to be a
stub.

---

## 3. Evidence

### 3.1 A runner on each plan, settling a trip at the right rate

Ten riders, the reseeded database, `pnpm plans:verify`:

```
  rider     plan         status    rate    cap      src      boost features
  0082d6c9  —            none      5%      ₦100     override 0     trips wallet payouts ratings notifications
  08a353bb  runner_free  active    10%     ₦200     plan     0     trips wallet payouts ratings notifications
  32b8cd06  runner_pro   expired   10%     ₦200     default  0     trips wallet payouts ratings notifications
  4270f23e  runner_plus  active    5%      ₦150     plan     1     trips wallet payouts ratings notifications analytics instant_payout
  794b2e10  —            none      0%      —        exempt   0     trips wallet payouts ratings notifications
  d3d6dc67  runner_plus  active    5%      ₦150     plan     1     trips wallet payouts ratings notifications analytics instant_payout
  da426b15  runner_pro   active    0%      ₦0       plan     2     trips wallet payouts ratings notifications analytics instant_payout priority_dispatch surge_access
```

Through seam 2 (`settle__runner_commission`), on a **₦4,000 runner fee**:

| plan                  | rate          | commission | why                                                |
| --------------------- | ------------- | ---------- | -------------------------------------------------- |
| no plan               | 10%, ₦200 cap | **₦200**   | the cap binds, not ₦400                            |
| Runner Plus           | 5%, ₦150 cap  | **₦150**   | the cap binds, not ₦200 — the acceptance criterion |
| Runner Pro            | 0%            | **₦0**     | a genuine zero                                     |
| Runner Plus, ₦810 fee | 5%            | **₦40.50** | the percentage binds, the cap does not             |

### 3.2 A lapse falls back to the default and keeps the basics

Rider `32b8cd06`, Runner Pro, period ended 6 days ago against a 3-day grace:

```
status   expired        lapsed   true
rate     10.00%         cap      ₦200        source   default   ← not the plan's 0%
boost    0                                                       ← not Pro's 2
features trips wallet payouts ratings notifications
locked   analytics instant_payout priority_dispatch surge_access
period_at  null                                                  ← no date promised
```

The floor is not a setting. Asserted in `scripts/qa/runner-plans.test.sql`: setting
`billing.runner_locked_features_when_lapsed` to `["…","payouts","wallet","ratings","trips"]` and
re-resolving still returns all five, and an admin `runner_feature_overrides` row switching
`payouts` off is likewise a no-op. `support` is not a feature key in either audience, which is the
strongest form of the rule — there is no switch to throw.

### 3.3 Cancel-at-period-end shows the correct date

Nnaemeka Ibe, Runner Plus, cancelled with 9 days left, read out of `runner_plan_state()`:

```
headline     "Ends on 20 Sep 2026"
body         "It will not renew. You keep your 5% rate and every plan feature until then."
period_kind  ends        period_at  2026-09-20T08:00:00+00:00     days_left  9
fee_pct      5.00        cap_kobo   15000        payout_speed  same_day
entitlements … analytics instant_payout          boost 1
```

And the two that must **not** name a date — a lapsed plan and a cancelled one — return
`period_at: null` and copy that says what is _not_ affected:

```
"Your plan ended and you are back on the standard rate. Your wallet, payouts,
 ratings and trip history are not affected. Renew in Money to get your rate back."
```

This is the bug the vendor app shipped once and fixed in `9b53105`. `period_at` is null for every
status where the stored period end is not a date the rider still holds, and `period_kind` says
what the date means when there is one. A screen rendering those two cannot repeat it.

### 3.4 The cross-resolver assertion, from both sides

Mine, `pnpm plans:verify` check 1 — **10 riders, identical rate, cap and source.**

Chidi's, case 39 of `scripts/qa/runner-commission.test.sql` — **39 cases, 0 failing**, including
_"Chidi and Amaka agree on fee_pct and cap_kobo for every runner → 10 of 10"_.

### 3.5 ADR-004

```
✓ every runner plan's dispatch_boost is 0..2 (runner_free=0, runner_plus=1, runner_pro=2)
✓ dispatch__plan_boost is clamped to 0..2 for every rider
✓ a Platinum rider on the free plan (rank 970) out-ranks a Bronze rider on the best plan (998)
✓ the biggest boost (2) is smaller than the gap between two grades (10)
```

**Seam 6 survived Ngozi's `000006`**, verified myself rather than assumed: the live
`dispatch__plan_boost` body is 853 characters and reads `runner_subscriptions`, not her
`select 0` stub, and it returns 1 / 2 / 0 / 1 for the four subscribed riders. Her
`to_regprocedure` guard is what made that true; the trap was real and she closed it.

### 3.6 Idempotency

`billing_apply_payment` replayed on the same reference: second call returns `applied: false`,
writes no second payment row, and does not move the period. Asserted.

---

## 4. The audience-leak audit

The highest-risk part of this slice, and not the schema. Every site that reads
`subscription_plans`, what it does, and what I did:

### Fixed

| Site                                                                    | What would have happened                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/vendor-pwa/…/billing/page.tsx:41`                                 | Listed every active plan. The three runner plans would have appeared in a **vendor's** picker, priced for a rider. Now `.eq('audience','vendor')`.                                                                                                                                                                                                                                                                                                                              |
| `apps/admin-web/…/vendors/[id]/_lib/queries.ts:141` (`loadActivePlans`) | The plan picker on a vendor's billing tab. Same leak, and worse now that the database refuses the pairing — it would have been a list of options that fail on save. Now `.eq('audience','vendor')`. Feeds both `assign-subscription-dialog` and `billing-override-dialog`, so those are covered.                                                                                                                                                                                |
| `apps/admin-web/…/plans/_lib/queries.ts:17`                             | Lists both audiences, which is right for a management page, but they interleaved by sort order. Now ordered by audience first, with a "Sold to" column in the table.                                                                                                                                                                                                                                                                                                            |
| **`plans/_components/plan-dialog.tsx` + `vendor-admin/_lib/labels.ts`** | **The one that would have cost data.** The feature checklist is a hardcoded eleven-key vendor list and the form submits whatever is ticked. Opening `runner_pro` and pressing Save would have written back a features array with `trips`, `instant_payout` and `surge_access` missing — legal, so no constraint catches it. The checklist is audience-scoped now, `audience` round-trips through the form, and the never-gated keys render "always on" rather than as a choice. |
| `admin_upsert_plan`                                                     | Validated features against the union, so a vendor plan could be given `surge_access`. Now validates against the plan's **own** audience, takes `audience` and the four new columns, and refuses `dispatch_boost > 2` with ADR-004 in the error detail.                                                                                                                                                                                                                          |
| `billing_apply_payment`                                                 | Took any plan for any vendor. Now takes exactly one of `_vendor_id` / `_runner_id` and refuses a plan sold to the other one.                                                                                                                                                                                                                                                                                                                                                    |
| `billing-checkout`                                                      | Resolved the vendor from the request. Now resolves the party from **the plan's audience**, so passing a `vendor_id` cannot buy a runner plan. `audience` and `runner_id` ride in the Paystack metadata; `billing-verify` and `paystack-webhook` apply whichever party the metadata names, cross-checked against the recorded attempt. One set of references, one webhook, one idempotency-key space.                                                                            |
| `scripts/seed-demo.mjs:1483`                                            | The vendor billing block keyed plans by code from an unfiltered read. Now `&audience=eq.vendor`, with the runner plans read separately where the riders are.                                                                                                                                                                                                                                                                                                                    |

### Checked and deliberately not changed

| Site                                                                           | Why it is safe                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin_set_plan_active`                                                        | Flips `is_active` by id. It means the same thing in both audiences; an audience filter there would be decoration. **This is the one the brief named that genuinely needs nothing.**                                                                                                                                                               |
| `vendor_billing_resolve:522`, `runner_commission_resolve:352`                  | Join a plan by an id that came from a subscription or an override row — and all four of those tables now carry a `before insert or update of plan_id` trigger, so the id cannot be a plan of the wrong audience. Safe by construction rather than by filter.                                                                                      |
| `admin_set_vendor_billing_override:1315`, `admin_set_vendor_subscription:1360` | Check `plan_not_found` by id with no audience filter. A runner plan id passed here is refused by the trigger with `wrong_audience` and a detail naming both sides, and the admin UI's picker is filtered, so it is unreachable through the app. I did not copy 100 lines of vendor RPC to turn a good error into a slightly different good error. |
| `vendor_subscription_history:692`                                              | Inner-joins `vendors`, so runner payments cannot appear in it.                                                                                                                                                                                                                                                                                    |
| `subscription_plans_read` RLS policy                                           | Lets any authenticated user read both audiences. A plan list is a price list, not a secret, and scoping it by audience would mean a role lookup on every read. The riders' own screen goes through `runner_plan_state()` anyway. Deliberate.                                                                                                      |

**And the part I trust more than any of the above:** filtering read sites is the half that rots,
because it is a thing the next person has to remember. Four triggers make the wrong pairing
impossible from any direction — the admin RPCs, the seed, a service-role script, anything written
next year — and a fifth stops a plan changing sides once anybody is on it. Both directions are
asserted in `scripts/qa/runner-plans.test.sql`.

---

## 5. Things I chose, that a reviewer should disagree with if they want to

**Exemption is a concession on the rate, not a bag of features.** Mirroring `vendor__entitlements`
gave an exempt rider everything, and the QA run against real data caught it: the walking-pilot
rider came back holding `surge_access` and the priority-dispatch badge. A vendor exemption is an
admin-declared special case; `runners.commission_exempt` means the narrower _we charge this rider
nothing_, and reading that as _give this rider everything_ hands out the two features this build
exists to sell. An admin who wants that has two explicit ways to say so. Two corrections fell out
of it, both because a runner's `mode` can be `'exempt'` while they hold a plan and a vendor's
never can: `lapsed` and the entitlement plan branch key off **the subscription**, not the mode.
Before the fix an exempted rider whose Pro plan had expired read as not lapsed and kept every Pro
feature.

**A free plan cannot lapse.** `billing_apply_payment` gives every subscription a one-month period
including a ₦0 one, so a rider on the free Runner plan would have read `past_due` the day after
their period end and `expired` three days later — a lapse notification and a locked feature list,
for a plan nobody was billed for. A zero-price plan short-circuits to `active`, and
`billing_expire_due` rolls its period forward instead. **The vendor `free` plan has the identical
bug and I did not fix it** (`08-FINDINGS.md`): vendor billing behaviour is out of scope, and the
two loops are now visibly different, which a reviewer will notice.

**Adding the runner keys to `billing.feature_keys` would have moved every vendor's entitlements.**
`vendor__entitlements` loops over every key in that array and locks anything the plan does not
list, so appending three runner keys would have given all twelve vendors three new locked features
and the admin editor three nonsense toggles. The list is still the union, because that is what a
plan is validated against. What changed is that `billing__feature_keys()` gained
`_audience text default 'vendor'` — the default is the whole trick, since both vendor call sites
call it with no arguments and keep resolving to exactly the eleven keys they always did, **with
not one character edited in either function**. Asserted: the vendor key list is unchanged and a
vendor's feature map still has exactly eleven entries.

**Moving down to the free plan schedules rather than switches.** A rider on Plus who picks the
free plan with days left keeps them; the response carries `scheduled: true` and `effective_at`.
The free plan's terms and the platform default are the same numbers by design, so they land in
the same place either way — but throwing away days somebody paid for to get there is not a thing
to do quietly.

**`runner_feature_overrides` is not in the contract.** Design §4.5 asks for per-rider feature
overrides and the entitlement engine reads them, so the table and the read path are here. The
admin RPC that writes it is Uche's, flagged to him.

---

## 6. Definition of done — honestly

- [x] Migration applies cleanly against the hosted project — applied, and re-applied idempotently twice since (see §8)
- [x] `pnpm db:types` regenerated and committed
- [x] `pnpm typecheck` — **9 of 9 packages**
- [~] `pnpm lint` — `@errand/admin-web` and `@errand/vendor-pwa` both clean. **`packages/ui` cannot lint on `main` either** (its script calls `eslint` and the dependency is not installed) and `prettier --check scripts/seed-demo.mjs` fails on `main` too. Both pre-existing, neither mine; I am not ticking those. Every file I touched is prettier-clean.
- [x] Every new RPC `security definer`, `search_path` pinned, caller resolved server-side, audit row written
- [x] RLS on all three new tables, policies written, no `using (true)`
- [x] `order_settlement_check` — untouched by this slice; nothing here writes to a wallet or the ledger
- [x] Real seeded data for every new surface — five subscriptions across free / plus / pro / lapsed / cancelled-at-period-end
- [n/a] Screenshots at 360px — this slice ships no UI. The runner plan screen is Kelechi's (`000008`); the admin plan surface is Uche's (`000007`). What I changed in `apps/` is query filters, one feature checklist and settings metadata.
- [x] `05-BOARD.md` current
- [x] `08-FINDINGS.md` — seven entries

---

## 7. Not done, and left for someone

1. **Admin RPCs for runner billing** — `admin_set_runner_billing_override`,
   `admin_set_runner_subscription`, `admin_extend_runner_subscription`,
   `admin_set_runner_feature`. Uche's by `04-TASKS/uche.md`; every table, view and read path they
   need is built. Detailed in `07-REQUESTS.md`.
2. **The /plans audience UI** — a selector for creating a runner plan, editors for
   `commission_max_kobo`, `payout_speed`, `payout_fee_kobo`, `dispatch_boost`. I did the minimum
   to stop the page corrupting data and left the design to Uche.
3. **The break-even line** — `01-DESIGN.md` §4.3 promises _"You did 41 trips last month — Plus
   would have earned you ₦1,640 more"_ and calls it the thing that converts. Everything needed is
   in the database and **nobody owns it** — not me, not Kelechi, not Uche. Written up in
   `08-FINDINGS.md` with the shape of the function.
4. **Subscription revenue never reaches `platform_ledger`.** `runner_subscription` is in
   `ledger_source` and nothing writes it; neither does `vendor_subscription`, which predates this
   build. The admin revenue page will under-report by every naira of subscription income. One
   `perform` in `billing_apply_payment` — which is shared with the vendor stack, so it changes
   what every vendor payment does, and that is a decision rather than a patch. `08-FINDINGS.md`.
5. **The edge functions are changed but not deployed.** `billing-checkout`, `billing-verify` and
   `paystack-webhook` carry the runner path in source and are typechecked; I have not run
   `supabase functions deploy`. A ₦0 plan works entirely in SQL through
   `runner_subscribe_to_plan`, so nothing is blocked until somebody buys a paid plan for real.
   **Supervisor: this needs a deploy before a rider can pay.**

---

## 8. Two corrections folded into an already-applied migration

`20260911000004` was pushed early, on the coordinator's instruction, so the queue would clear for
Emeka. Two defects were found afterwards by testing rather than by reading, and both are
`create or replace function` bodies:

1. the exemption/entitlement problem in §5;
2. `to_char(5.00, 'FM990.99')` returns `'5.'`, so the cancel-at-period-end copy read **"You keep
   your 5.% rate"** — caught by looking at the rendered string rather than at the typecheck.

Both were applied to the linked project by **re-running the migration, which is idempotent**, and
folded into the migration file itself so the repo and the database agree. That follows Obiora's
precedent for `000001`'s two privilege defects, which the supervisor accepted for the same reason:
a fixup numbered above `000008` is one stray `db push` away from taking the head of the queue.

---

## 9. Seed change pending a run

`scripts/seed-demo.mjs` parked the lapsed subscription on rider 6, **Tobe Onwuka** — who is the
`plan` fixture Chidi's suite builds its whole ladder on, by display name. His case 4c updates by
`runner_id`, caught my seeded row as well as his own, and tripped the
`runner_subscriptions_one_live` unique index: 39 green became a hard error, and the only thing
that had changed was my seed.

The lapsed rider is moved to 9, and riders 3, 4, 6 and 8 are now documented in the seed as his
fixtures. **This is committed but not yet run** — the database was reseeded while I was down and I
am not running `--reset` again. Proved instead by running his file against the corrected state
(his colliding row removed inside the same rolled-back transaction, his file untouched): 39 cases,
0 failing. **Supervisor: please re-run the seed when convenient; nothing depends on it but the
next person to run Chidi's suite.**

---

## 10. How to check this yourself

```bash
pnpm plans:verify                                                     # six standing checks
supabase db query --linked -f scripts/qa/runner-plans.test.sql        # 11 sections, the acceptance suite
supabase db query --linked -f scripts/qa/runner-commission.test.sql   # Chidi's 39; case 39 is ours
```

The two are different tools and both are worth keeping. `runner-plans.test.sql` **constructs**
five exact plan states on real riders, asserts every acceptance criterion against them and rolls
back, so it proves the behaviour without depending on what the seed happens to hold — it clears
the seeded subscriptions inside its own transaction for exactly that reason, after an earlier
version broke the moment the seed grew a plan block. `plans:verify` asserts the standing
invariants against whatever is really in the database right now, which is what caught the
exemption bug: the constructed test could not find it, because I had not thought to construct an
exempt rider.

Both run against the live hosted schema and leave nothing behind — Nkiru's `begin; … rollback;`
technique, which is also how this migration was proved correct before it was pushed.

---

## 11. `20260911000009` — two access defects, and the reason I did not find them

Uche found both with a role-switch probe after `000004` was merged. Neither is a data leak — both
are lockouts, the safe direction — but between them they made Kelechi's plan screen unbuildable.

|     | Defect                                                                                                                                                                                                                                                                  | Symptom                                                                                                                |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1   | `runner__whose` resolved the **caller** as a rider before asking whether the caller was an admin naming somebody. `runner__resolve()` raises `no_runner` first, so the admin branch below was unreachable for any admin who is not also a rider — which is all of them. | `runner_entitlements`, `runner_has_feature` and `runner_plan_state` answered `no_runner` to every admin in the system. |
| 2   | `runner_billing_state` is a `security_invoker` view over `runner__billing_state`, which `000004` revokes from `authenticated`. A view does not launder function `EXECUTE`.                                                                                              | `permission denied for function runner__billing_state`, for admin and rider alike.                                     |

Defect 2 is the third instance of the trap Obiora wrote up in `08-FINDINGS.md` (his
`admin_settlement_recon`, Uche's two, mine). His settled shape is a guarded wrapper the invoker may
call, with the real function staying shut. His is admin-only because his surface is; **mine had to
be self-or-admin**, because a rider reads their own row through this view. `runner_billing_resolve`
already was exactly that function — `security definer`, granted to `authenticated`, filtered to the
caller's own row or to everything for an admin — so the view now reads through it.

**What I deliberately did not do:** grant `execute` on `runner__billing_state` to `authenticated`.
One line, it fixes the symptom, and it would have turned a lockout into a disclosure — that
function is the unguarded internal both resolvers read, so EXECUTE on it lets any rider read any
other rider's rate, cap, plan, period and the admin's override note. A view's `where` clause does
not protect a direct call to the function the view happens to use.

### The evidence, as the real roles

`scripts/qa/runner-billing-access.sql`, nine cases under `set role authenticated` with a real uid
in `request.jwt.claims` — once as an admin, once as a rider. **Against the unfixed schema**, it
reports exactly the two defects and nothing else:

```
1 FAIL  admin refused: no_runner
2 FAIL  admin refused: no_runner
3 FAIL  admin refused: no_runner
4 FAIL  admin refused the view: permission denied for function runner__billing_state
5 FAIL  rider refused the view: permission denied for function runner__billing_state
6 FAIL  not evaluated
7 ok    rider read their own runner_plan_state() with no argument
8 ok    rider naming another rider: forbidden
9 ok    internal refused, and the resolver returned 0 rows for another rider
```

**Against the live schema with `000009` applied**, 9 of 9:

```
1 ok  admin read runner_plan_state(another rider)
2 ok  admin read runner_entitlements(another rider)
3 ok  admin read runner_has_feature(another rider, payouts)
4 ok  admin read 10 rows from runner_billing_state
5 ok  rider read their own row from runner_billing_state
6 ok  and it is their own row, nobody else's
7 ok  rider read their own runner_plan_state() with no argument
8 ok  rider naming another rider: forbidden
9 ok  internal refused (permission denied for function run…), and the resolver returned 0 rows
```

Cases 7, 8 and 9 passed **before** the fix as well, and that is the point of including them: they
are the guarantees the fix must not have loosened. A rider naming somebody else still gets
`forbidden`, and a rider still cannot reach the internal nor read another rider's row through the
resolver. `runner-plans.test.sql` and `pnpm plans:verify` both still pass unchanged.

### Why three green proofs missed it

`supabase db query --linked` **connects as a superuser**. Every `revoke` is invisible to it, RLS is
bypassed, and `auth.uid()` is null — so every `has_role(auth.uid(), 'admin')` guard takes its
_internal_ branch, the one written for cron and settlement. A `begin; … rollback;` dry run
therefore exercises exactly one caller, an omnipotent one with no JWT, and looks green while every
statement about privilege in the migration goes untested.

My own eleven-section suite could not have caught either defect for that reason, and neither could
the other three I ran. **A dry run proves arithmetic, not access.** Written up in `06-LOG.md` and
`08-FINDINGS.md`, with the suggestion that `03-GUIDELINES.md` carry it next to the screenshot rule
— which exists for the identical reason, that a typecheck passing is not evidence a page renders.

I have also logged the bigger version: four instances of the view/EXECUTE trap in one build means
the note is not where people look, and a standing QA assertion that walks `pg_views` and fails on
any definition calling a function `authenticated` cannot execute would have caught all four before
they were pushed. About thirty lines, and nobody owns it.
