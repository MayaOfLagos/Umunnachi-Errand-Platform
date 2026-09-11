# Money build — contract

**This file is law.** Every signature, column name, setting key and enum value below is frozen. Build against it exactly, even where you would have chosen differently — the whole point is that eight agents can work at once because the interfaces were agreed before anyone started.

If you need something changed here, write it in `07-REQUESTS.md` and carry on with the rest of your slice. **Never edit another agent's migration, and never change a signature in this file yourself.**

---

## 0. Migration allocation

One file each. Yours and only yours.

| Agent | File |
| --- | --- |
| Obiora | `supabase/migrations/20260911000001_money_foundation.sql` |
| Nkiru | `supabase/migrations/20260911000002_pricing_engine.sql` |
| Chidi | `supabase/migrations/20260911000003_runner_commission.sql` |
| Amaka | `supabase/migrations/20260911000004_runner_plans.sql` |
| Emeka | `supabase/migrations/20260911000005_cash_and_debt.sql` |
| Ngozi | `supabase/migrations/20260911000006_runner_score.sql` |
| Uche | `supabase/migrations/20260911000007_admin_money.sql` |
| Kelechi | `supabase/migrations/20260911000008_runner_money_surfaces.sql` |

They apply in numeric order. Anything you need from a lower number, you may assume exists. Anything in a higher number, you must not depend on.

---

## 1. Enums

```sql
-- Obiora
create type public.ledger_source as enum (
  'vendor_commission', 'service_fee', 'runner_commission', 'runner_subscription',
  'vendor_subscription', 'runner_payout_fee', 'runner_incentive', 'refund', 'adjustment'
);

-- Emeka
alter type public.payment_provider add value if not exists 'cash';
create type public.payment_method as enum ('wallet', 'card', 'transfer', 'cash');

-- debt_reason: ALREADY CREATED in 20260911000001 and live on main. Seam 5's
-- frozen signature takes it, and a function cannot be created against a type
-- that does not exist, so Obiora had to ship it. EMEKA: a bare `create type`
-- will fail. Drop it, or guard it the same way:
--   do $$ begin create type public.debt_reason as enum (...);
--   exception when duplicate_object then null; end $$;

-- Ngozi
create type public.runner_grade as enum ('bronze', 'silver', 'gold', 'platinum');

-- Amaka
create type public.plan_audience as enum ('vendor', 'runner');
```

`tx_type` already contains `commission` — use it, do not add a value.

---

## 2. Tables

### 2.1 `platform_ledger` — Obiora

Every kobo Errand earns or pays out. May go negative; that is deliberate (ADR-001).

```sql
create table public.platform_ledger (
  id               uuid primary key default gen_random_uuid(),
  source           public.ledger_source not null,
  signed_kobo      bigint not null check (signed_kobo <> 0),  -- + earned, − paid out
  currency         public.currency not null default 'NGN',
  related_order_id uuid references public.orders(id) on delete set null,
  related_user_id  uuid references public.profiles(id) on delete set null,  -- who it came from
  related_vendor_id uuid references public.vendors(id) on delete set null,
  note             text,
  metadata         jsonb not null default '{}'::jsonb,
  idempotency_key  text unique,
  created_at       timestamptz not null default now()
);
```

`signed_kobo` carries direction; there is no separate `direction` column here. This differs from `wallet_transactions` on purpose — the platform's balance is a signed running total, a wallet's is not.

**Indexes:** `(created_at desc)`, `(source, created_at desc)`, `(related_order_id)`, `(related_user_id)`.
**RLS:** enabled. `select` for admins only. No insert/update/delete policy at all — writes go through `record_platform_ledger` only.

### 2.2 `runner_debt_ledger` + `runners.debt_kobo` — Emeka

```sql
create table public.runner_debt_ledger (
  id               uuid primary key default gen_random_uuid(),
  runner_id        uuid not null references public.runners(user_id) on delete cascade,
  reason           public.debt_reason not null,
  signed_kobo      bigint not null check (signed_kobo <> 0),  -- + incurred, − cleared
  balance_after    bigint not null,
  related_order_id uuid references public.orders(id) on delete set null,
  note             text,
  actor_id         uuid references public.profiles(id) on delete set null,
  idempotency_key  text unique,
  created_at       timestamptz not null default now()
);

alter table public.runners
  add column if not exists debt_kobo        bigint  not null default 0 check (debt_kobo >= 0),
  add column if not exists cash_eligible    boolean not null default false,
  add column if not exists debt_blocked_at  timestamptz;
```

`debt_kobo` is maintained by a trigger on `runner_debt_ledger`, exactly mirroring `apply_wallet_transaction`. **Do not touch `apply_wallet_transaction` itself** (ADR-002).
**RLS:** a runner reads their own rows; admins read all; no direct writes.

### 2.3 `runner_subscriptions` + `runner_billing_overrides` — Amaka

Mirror `vendor_subscriptions` / `vendor_billing_overrides` column for column, swapping `vendor_id` for `runner_id`. Reuse `public.sub_status` — do not create a parallel enum.

```sql
alter table public.subscription_plans
  add column if not exists audience public.plan_audience not null default 'vendor';

alter table public.subscription_plans
  add column if not exists commission_max_kobo bigint check (commission_max_kobo is null or commission_max_kobo >= 0),
  add column if not exists payout_speed        text    not null default 'next_day'
    check (payout_speed in ('next_day','same_day','instant')),
  add column if not exists payout_fee_kobo     bigint  not null default 0 check (payout_fee_kobo >= 0),
  add column if not exists dispatch_boost      int     not null default 0 check (dispatch_boost between 0 and 2);

create table public.runner_subscriptions (
  id                   uuid primary key default gen_random_uuid(),
  runner_id            uuid not null references public.runners(user_id) on delete cascade,
  plan_id              uuid not null references public.subscription_plans(id) on delete restrict,
  status               public.sub_status not null default 'active',
  current_period_start timestamptz not null default now(),
  current_period_end   timestamptz not null,
  cancel_at_period_end boolean not null default false,
  source               text not null default 'self' check (source in ('self','admin')),
  note                 text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table public.runner_billing_overrides (
  runner_id       uuid primary key references public.runners(user_id) on delete cascade,
  mode            text check (mode in ('platform_pct','subscription','exempt')),
  custom_fee_pct  numeric(5,2) check (custom_fee_pct is null or custom_fee_pct between 0 and 100),
  custom_max_kobo bigint check (custom_max_kobo is null or custom_max_kobo >= 0),
  plan_id         uuid references public.subscription_plans(id) on delete set null,
  note            text,
  set_by          uuid references public.profiles(id) on delete set null,
  set_at          timestamptz not null default now()
);
```

**`dispatch_boost` is capped at 2 by the check constraint. That cap enforces ADR-004 and must not be raised.** The grade gap in `dispatch_rank` is 10 per grade, so a plan boost can never cross a grade, let alone a distance band.

Seeded runner plans (`audience = 'runner'`):

| code | name | price_kobo | commission_pct | commission_max_kobo | payout_speed | payout_fee_kobo | dispatch_boost | features |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `runner_free` | Runner | 0 | 10.00 | 20000 | `next_day` | 0 | 0 | `{trips,wallet,payouts,ratings,notifications}` |
| `runner_plus` | Runner Plus | 200000 | 5.00 | 15000 | `same_day` | 5000 | 1 | `{…,analytics,instant_payout}` |
| `runner_pro` | Runner Pro | 500000 | 0.00 | 0 | `instant` | 0 | 2 | `{…,analytics,instant_payout,priority_dispatch,surge_access}` |

Add `instant_payout` and `surge_access` to `billing.feature_keys`.

### 2.4 Runner score columns — Ngozi

```sql
alter table public.runners
  add column if not exists score              int not null default 0 check (score between 0 and 100),
  add column if not exists grade              public.runner_grade not null default 'bronze',
  add column if not exists grade_override     public.runner_grade,
  add column if not exists grade_override_by  uuid references public.profiles(id) on delete set null,
  add column if not exists grade_override_until timestamptz,
  add column if not exists score_computed_at  timestamptz,
  add column if not exists score_breakdown    jsonb not null default '{}'::jsonb,
  add column if not exists first_online_at    timestamptz;

alter table public.runner_offers
  add column if not exists decline_reason text,
  add column if not exists responded_within_ms int;

alter table public.runner_status
  add column if not exists online_since timestamptz;   -- queue age (ADR-004 layer 4)
```

### 2.5 Order columns — Obiora owns `runner_fee_kobo`, Emeka owns `payment_method`

```sql
-- Obiora
alter table public.orders
  add column if not exists runner_fee_kobo bigint not null default 0 check (runner_fee_kobo >= 0);
update public.orders set runner_fee_kobo = delivery_fee_kobo where runner_fee_kobo = 0;

-- Emeka
alter table public.orders
  add column if not exists payment_method public.payment_method not null default 'wallet';
```

---

## 3. The settlement seams — frozen signatures

Obiora ships `runner_confirm_delivery` calling all five, plus a **correct stub** for seams 2, 3 and 5 so the system is whole on day one. Chidi and Emeka replace their seam's body with `create or replace function` in their own migration. **Nobody but Obiora edits `runner_confirm_delivery`.**

```sql
-- Seam 1 · Obiora. What the runner is paid.
create or replace function public.settle__resolve_runner_fee(_order_id uuid)
returns bigint

-- Seam 2 · stub by Obiora (returns zeros), implemented by CHIDI.
create or replace function public.settle__runner_commission(
  _order_id uuid, _runner_id uuid, _runner_fee_kobo bigint
) returns jsonb
-- => { "commission_kobo": 0, "rate_pct": 0, "cap_kobo": null, "source": "none", "plan_code": null }

-- Seam 3 · stub by Obiora (returns 'digital'), implemented by EMEKA.
create or replace function public.settle__payment_mode(_order_id uuid)
returns text   -- 'digital' | 'cash'

-- Seam 4 · Obiora. The only writer of platform_ledger.
create or replace function public.record_platform_ledger(
  _source public.ledger_source, _signed_kobo bigint, _order_id uuid,
  _user_id uuid, _vendor_id uuid, _note text, _idempotency_key text
) returns uuid

-- Seam 5 · stub by Obiora (no-op), implemented by EMEKA.
create or replace function public.settle__runner_debt(
  _order_id uuid, _runner_id uuid, _amount_kobo bigint, _reason public.debt_reason
) returns bigint   -- new debt balance

-- Seam 6 · stub by NGOZI (returns 0), implemented by AMAKA.
-- Exists so dispatch does not depend on the plans migration landing first.
create or replace function public.dispatch__plan_boost(_runner_id uuid)
returns int   -- 0..2 only; Amaka's implementation must clamp to the plan's dispatch_boost
```

### 3.1 Settlement order of operations — Obiora

Inside one transaction, in this exact order:

1. Resolve `v_runner_fee := settle__resolve_runner_fee(order)` and `v_tip`.
2. `v_mode := settle__payment_mode(order)`.
3. `v_comm := settle__runner_commission(order, runner, v_runner_fee)`.
4. **Vendor:** credit `subtotal × (1 − vendor_pct/100)` — unchanged behaviour. Record the vendor commission remainder to `platform_ledger` (`vendor_commission`).
5. **Service fee:** record `service_fee_kobo` to `platform_ledger` (`service_fee`).
6. **Runner:** credit `v_runner_fee − commission_kobo` as `earning`; credit `v_tip` in full as `tip`. If `commission_kobo > 0`, write a `commission` `wallet_transactions` row **for the record** with `direction '-'`… **no.** Credit the *net* only, and record the commission in `platform_ledger` (`runner_commission`). Two rows in two ledgers, never a debit against a wallet that never held the gross.
7. If `v_mode = 'cash'`: see §3.1b. The runner's wallet credit in step 6 does **not** happen for a cash order.
8. `perform public.order_settlement_check(_order_id);` — **last, inside the transaction.**

### 3.1b Cash settlement — corrected 2026-09-11

> **This replaces the original step 7, which did not balance.** Obiora found it during the foundation slice: steps 4–6 are unconditional and already account for all of `total_kobo`, so adding a `cash_collected` claim of `vendor_net + platform_take` on top counted the order one and a half times. The corrected model below is what `settle__components` already implements on `main`.

On a cash order the rider physically holds `total_kobo`. Crediting their wallet as well would pay them twice. So:

| Step | Movement |
| --- | --- |
| Vendor | wallet **+= `vendor_net`** — they are owed their money however the customer paid |
| Platform | `platform_ledger` **+= `platform_take`** |
| Runner debt | **+= `total_kobo`**, reason `cash_collected` — all the cash in their pocket |
| Runner debt | **−= `runner_net + tip`**, reason `earnings_applied` — their own share of that cash |
| Runner wallet | **unchanged** — they already hold it |

Net debt afterwards is `vendor_net + platform_take`, which is what the rider genuinely owes. Expressing it as two movements rather than one pre-netted figure keeps the cash flow visible in the ledger.

**The balance then closes**, because the rider's earnings arrive as `debt_applied` instead of as a wallet credit:

```
total = vendor_net + 0 (wallet) + platform_take + debt_applied(runner_net + tip)
```

Idempotency keys, exactly these strings:

| Row | Key |
| --- | --- |
| Vendor earning | `vendor-earning:<order_id>` *(existing — do not change)* |
| Runner earning | `runner-fee:<order_id>` *(existing — do not change)* |
| Runner tip | `runner-tip:<order_id>` *(existing)* |
| Platform vendor commission | `platform:vendor_commission:<order_id>` |
| Platform service fee | `platform:service_fee:<order_id>` |
| Platform runner commission | `platform:runner_commission:<order_id>` |
| Runner cash debt | `debt:cash:<order_id>` |

### 3.2 `order_settlement_check` — Obiora

```sql
create or replace function public.order_settlement_check(_order_id uuid)
returns jsonb
```

Raises `settlement_imbalance` with a detail naming every component when:

```
orders.total_kobo  <>  vendor_net + runner_net + tip + platform_take
                       + debt_applied + goods_budget
```

Shipped on `main` in `20260911000001`. Read `settle__components` before you assume what a component means — two of them are not what you would guess:

- **`debt_applied`** is earnings redirected to debt (`settle__debt_applied`), **not** the cash claim. See §3.1b.
- **`goods_budget`** covers custom errands, where `vendor_id` is null and `subtotal_kobo` is a shopping budget that is currently charged to the customer and credited to nobody. It is zero for every order that has a vendor. Obiora carved it out explicitly so six delivered errands would not fail a check they could never pass — **the underlying money bug is real and unfixed**; see `08-FINDINGS.md`.

It reads what was actually written rather than recomputing from rates, which is why all 209 historical orders passed despite vendor rates ranging 8.5%–12%.

It must be **callable standalone** so QA and the admin console can audit any historical order. Cancelled and non-delivered orders return `{"skipped": true}` rather than raising.

---

## 4. Resolvers — frozen signatures

```sql
-- CHIDI. The one answer to "what rate does this runner pay?"
create or replace function public.runner_commission_resolve(_runner_id uuid)
returns table (
  runner_id uuid, mode text, rate_pct numeric, cap_kobo bigint,
  source text,          -- 'override' | 'plan' | 'default' | 'exempt'
  plan_id uuid, plan_code text, override_note text
)

-- AMAKA. Mirrors vendor_billing_resolve field for field where the concept exists.
create or replace function public.runner_billing_resolve(_runner_id uuid)
returns table (
  runner_id uuid, mode text, default_mode text,
  override_mode text, override_fee_pct numeric, override_max_kobo bigint,
  override_plan_id uuid, override_note text, override_set_by uuid, override_set_at timestamptz,
  plan_id uuid, plan_code text, plan_name text, plan_price_kobo bigint, plan_interval text,
  plan_features text[], plan_commission_pct numeric, plan_commission_max_kobo bigint,
  plan_payout_speed text, plan_payout_fee_kobo bigint, plan_dispatch_boost int,
  subscription_id uuid, raw_status text, status text,
  current_period_start timestamptz, current_period_end timestamptz,
  cancel_at_period_end boolean, subscription_source text,
  grace_days int, grace_ends_at timestamptz, in_grace boolean, lapsed boolean,
  exempt boolean, fee_pct numeric, cap_kobo bigint, fee_source text, days_left int
)

create or replace function public.runner_entitlements(_runner_id uuid) returns text[]

-- NGOZI.
create or replace function public.runner_score_recompute(_runner_id uuid) returns jsonb
create or replace function public.runner_score_recompute_all() returns jsonb
create or replace function public.runner_effective_grade(_runner_id uuid) returns public.runner_grade
```

**`runner_commission_resolve` is the single source of truth for the rate.** `settle__runner_commission` calls it and nothing else. Amaka's `runner_billing_resolve` is the richer read model for UI; it must agree with Chidi's resolver on `fee_pct` and `cap_kobo` for every runner, and a QA assertion checks exactly that.

Resolution precedence, identical to vendors:

```
override.mode = 'exempt'        → 0%, no cap
override.custom_fee_pct is set  → that %, override.custom_max_kobo ?? default cap
active plan exists              → plan.commission_pct, plan.commission_max_kobo
otherwise                       → pricing.runner_commission_pct, pricing.runner_commission_max_kobo
lapsed subscription             → fall back to the default, never to 0
```

---

## 5. Dispatch v2 — Ngozi

`find_dispatch_candidates` keeps its **existing signature** — the `dispatch-order` Edge Function calls it and is not being redeployed in this build. Add two columns to the returned table, appended at the end: `grade public.runner_grade`, `dispatch_rank int`.

```
band        := width_bucket(distance_meters, array[500, 1500, 3000, 5000, 8000])
grade_pts   := bronze 0 · silver 10 · gold 20 · platinum 30
boost       := plan.dispatch_boost        -- 0..2, constrained (ADR-004)
idle_since  := greatest(runner_status.online_since, last job completed_at)
queue_secs  := extract(epoch from now() - idle_since)

dispatch_rank := (band * 1000) - grade_pts - boost      -- lower is better
order by dispatch_rank asc, queue_secs desc, rating_avg desc
```

**Corrected 2026-09-11, after Ngozi built the first version.** Three changes, all from her findings:

1. **Queue age is time since you were last busy, not since you logged on.** The original read `online_since` alone, which means a rider twelve hours into a shift wins every tie all day — including two minutes after finishing a delivery, against someone who has genuinely been waiting forty. Riders already know the opposite rule from the motor park, and getting it backwards would make the fairest-looking layer the most resented. `idle_since` is the later of going online and finishing the last job.
2. **Bands now run to 8 km**, matching `dispatch.radius_expansion_km` of `[3,5,8]`. They previously stopped at 3 km, so on the third attempt — exactly when delivery time is already bad — a rider at 3.1 km and one at 7.9 km ranked as equidistant.
3. **A runner holding a live pending offer is excluded from candidacy.** `find_dispatch_candidates` excludes runners on an active order but not runners who already have an unexpired offer in hand, so the same rider can be offered two jobs at once. The new ranking makes that systematically worse for exactly the riders it rewards.

**Seam 6 has a migration-order trap.** `dispatch__plan_boost` is the only stub whose implementation sits at a *lower* number than its stub (Amaka `000004`, Ngozi `000006`), so an unguarded `create or replace` in `000006` overwrites her work with `select 0` — surviving her push and dying on a rebuild, silently. Ngozi's migration guards it and carries a standing assertion. **Amaka: do not assume your body survives; check it after `000006` lands.**

`band * 1000` guarantees no combination of grade and boost crosses a band. **A QA assertion asserts a Platinum free rider outranks a Bronze Pro rider in the same band.** If that fails, ADR-004 is broken.

New-rider grace (pre-mortem 5.3): a runner with `first_online_at > now() - 30 days` **or** fewer than 20 trips ranks as `silver`, never below.

---

## 6. Settings keys

Add via `insert … on conflict (key) do nothing`, exactly these keys and defaults:

| Key | Default | Public | Owner |
| --- | --- | --- | --- |
| `pricing.runner_commission_pct` | `10.0` | false | Chidi |
| `pricing.runner_commission_max_kobo` | `20000` | false | Chidi |
| `pricing.runner_fee_pct_of_delivery` | `100` | false | Nkiru |
| `billing.runner_default_mode` | `"platform_pct"` | false | Amaka |
| `billing.runner_grace_days` | `3` | false | Amaka |
| `billing.runner_subscription_required` | `false` | false | Amaka |
| `runner.cash_enabled` | `false` | true | Emeka |
| `runner.max_debt_kobo` | `500000` | false | Emeka |
| `runner.debt_auto_apply_earnings` | `true` | false | Emeka |
| `score.window_days` | `30` | false | Ngozi |
| `score.new_runner_grace_days` | `30` | false | Ngozi |
| `score.min_trips_for_grade` | `20` | false | Ngozi |
| `score.weights` | `{"acceptance":25,"completion":25,"on_time":20,"rating":20,"activity":10}` | false | Ngozi |
| `dispatch.grade_points` | `{"bronze":0,"silver":10,"gold":20,"platinum":30}` | false | Ngozi |
| `payouts.instant_enabled` | `true` | false | Kelechi |

Every one of these also needs an entry in `apps/admin-web/src/components/settings/key-meta.ts` so the settings page renders a proper label, description and input type. That is the owning agent's job, not Uche's.

**`runner.cash_enabled` ships `false`.** The cash flow is built, seeded and tested; the switch stays off (pre-mortem 5.5).

---

## 7. RPC naming and audit rules

- Runner-callable: `runner_*`, resolving the caller via the existing `runner__resolve()`. Never trust a `_runner_id` argument from a client.
- Admin-callable: `admin_*`, guarded with `has_role(auth.uid(), 'admin')`.
- Internal helpers: `settle__*`, `runner__*`, `billing__*` — double underscore means *not for clients*; revoke `execute` from `anon` and `authenticated`.
- Every mutation writes an audit row: runner actions via `runner__audit`, admin actions via the existing `audit_log` insert used across `admin_*` functions.
- Every function: `security definer`, `set search_path = public` (add `, extensions` only where PostGIS or pgcrypto is used).

New audit actions, exactly these strings: `commission.charged` · `debt.incurred` · `debt.repaid` · `debt.written_off` · `plan.subscribed` · `plan.cancelled` · `plan.changed` · `grade.changed` · `grade.overridden` · `payout.instant` · `settlement.imbalance`.

---

## 8. TypeScript and UI contracts

- Regenerate `packages/db-types` with `pnpm db:types` **after** your migration is pushed. If you and another agent both regenerate, the later merge wins — do not hand-edit the file to resolve a conflict, regenerate it.
- Money formatting: `formatNaira` from each app's existing `lib/format`. Never build a currency string by hand — the ₦ glyph needs the `latin-ext` subset (see `docs/runner-build/01-DESIGN.md`).
- Runner UI: Ọsọ v3 components only — `Card`, `ListCard`, `ListStack`, `Medallion`, `Money`, `StatusPill`, `HeroCard` from `@/components/oso`. Read their doc comments; `ListCard`'s `icon` is deliberately optional.
- Admin UI: shadcn, `components/base/toast`, an `InfoHint` tooltip for anything that needs explaining rather than a long description.
- Every new route gets a `loading.tsx` skeleton shaped like the real page.

---

## 9. What you may assume already exists

`runner__resolve()` · `runner__require_active(uuid)` · `runner__audit(uuid, text, text, uuid, jsonb)` · `runner__notify(uuid, text, text, text, uuid, jsonb, boolean)` · `has_role(uuid, app_role)` · `billing__setting_text(text, text)` · `billing__setting_array(text, text[])` · `apply_wallet_transaction` trigger · `vendor_billing_resolve` · `find_dispatch_candidates` · `advance_order_to_runner_accepted` · `wallet_recon_runs` / `wallet_recon_results`.

Read a function before you assume its behaviour. Two agents have already been wrong about `vendor_cancel_subscription` this month.
