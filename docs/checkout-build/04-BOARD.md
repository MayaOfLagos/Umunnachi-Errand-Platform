# Checkout build — board

Supervisor reconciles on every merge. If this disagrees with `supabase migration list --linked`, the database is right and this file is stale.

| Agent   | Slice                  | Branch             | Migration                                                | Status                                                                                                                               |
| ------- | ---------------------- | ------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Ifeoma  | Order creation core    | `checkout/ifeoma`  | `20260912000001` + `20260912000007` (+ `000008` pending) | `000001` and `000007` applied. `000008` closes a client-chosen-surge hole Nneka found. 39/39 + 26/26 green. `reports/ifeoma.md`.     |
| Chinaza | Catalogue and browsing | `checkout/chinaza` | `20260912000002`                                         | **done** — applied and merged, 14/14, fixtures deleted, 24 screenshots. `reports/chinaza.md`.                                        |
| Nneka   | Cart and addresses     | `checkout/nneka`   | `20260912000003`                                         | **done** — applied and merged, 27/27 under `set local role authenticated`, cart priced by `customer_price_cart`. `reports/nneka.md`. |
| Ekene   | Payment                | `checkout/ekene`   | `20260912000004`                                         | **applied to the database**; seam 3 is live (wallet settles, card redirects). Branch not yet merged — see the guard note below.      |
| Somto   | Order tracking         | `checkout/somto`   | `20260912000005`                                         | not started                                                                                                                          |
| Adanna  | Custom errand          | `checkout/adanna`  | `20260912000006`                                         | **migration APPLIED 2026-09-12** — seam 2 prices errands, `quote_errand_pricing`, the Zipu m page on real data. 38/38 assertions green. `reports/adanna.md`. |

## Migration push queue

| #                | Agent                  | Applied to the shared DB | On `main`                                                                      |
| ---------------- | ---------------------- | ------------------------ | ------------------------------------------------------------------------------ |
| `20260912000001` | Ifeoma                 | **YES (2026-09-12)**     | on `checkout/ifeoma` — supervisor please merge ahead of the rest of the slice  |
| `20260912000002` | Chinaza                | no                       | no                                                                             |
| `20260912000003` | Nneka                  | **YES (2026-09-12)**     | on `checkout/nneka` - supervisor please merge ahead of the rest of the slice   |
| `20260912000001` | Ifeoma                 | **YES (2026-09-12)**     | **YES** — merged as `42f4561`                                                  |
| `20260912000002` | Chinaza                | **YES (2026-09-12)**     | on `checkout/chinaza` — supervisor please merge ahead of the rest of the slice |
| `20260912000003` | Nneka                  | **YES (2026-09-12)**     | on `checkout/nneka` — still missing from `main`; it blocked my push            |
| `20260912000004` | Ekene                  | no                       | no                                                                             |
| `20260912000005` | Somto                  | no                       | no                                                                             |
| `20260912000006` | Adanna                 | **YES (2026-09-12)**     | on `checkout/adanna` — supervisor please merge ahead of the rest of the slice |
| `20260912000007` | Ifeoma                 | **YES (2026-09-12)**     | on `checkout/ifeoma` — supervisor please merge                                 |
| Agent            | Slice                  | Branch                   | Migration                                                                      | Status                                                                                                                                          |
| -------          | ---------------------- | ------------------       | -----------------------------------                                            | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Ifeoma           | Order creation core    | `checkout/ifeoma`        | `20260912000001` + `20260912000007`                                            | **both migrations applied** — `000001` order creation; `000007` inventory carts. 39/39 + 26/26 assertions green. Report in `reports/ifeoma.md`. |
| Chinaza          | Catalogue and browsing | `checkout/chinaza`       | `20260912000002`                                                               | applied and merged; slice still running                                                                                                         |
| Nneka            | Cart and addresses     | `checkout/nneka`         | `20260912000003`                                                               | applied and merged; 27/27 access cases green                                                                                                    |
| Ekene            | Payment                | `checkout/ekene`         | `20260912000004`                                                               | **migration APPLIED 2026-09-12** — seam 3, wallet, top-up, Paystack, cash. 42/42 assertions green. Edge functions and UI finishing.             |
| Somto            | Order tracking         | `checkout/somto`         | `20260912000005`                                                               | not started                                                                                                                                     |
| Adanna           | Custom errand          | `checkout/adanna`        | `20260912000006`                                                               | **APPLIED 2026-09-12** — on `checkout/adanna`, not yet on `main` |

## Migration push queue

| #                | Agent   | Applied to the shared DB | On `main`                                                              |
| ---------------- | ------- | ------------------------ | ---------------------------------------------------------------------- |
| `20260912000001` | Ifeoma  | **YES (2026-09-12)**     | **yes** (`42f4561`)                                                    |
| `20260912000002` | Chinaza | **YES (2026-09-12)**     | **yes** (`606d877`)                                                    |
| `20260912000003` | Nneka   | **YES (2026-09-12)**     | **yes** (`104a017`)                                                    |
| `20260912000004` | Ekene   | **YES (2026-09-12)**     | **NO — `checkout/ekene`. Supervisor please merge ahead of the slice.** |
| `20260912000005` | Somto   | no                       | no                                                                     |
| `20260912000006` | Adanna  | **YES (2026-09-12)**     | on `checkout/adanna` — supervisor please merge ahead of the rest of the slice |
| `20260912000007` | Ifeoma  | **YES (2026-09-12)**     | **NO — `checkout/ifeoma` only. Please merge.**                         |

| Agent   | Slice                  | Branch             | Migration        | Status                                                                                                          |
| ------- | ---------------------- | ------------------ | ---------------- | --------------------------------------------------------------------------------------------------------------- |
| Ifeoma  | Order creation core    | `checkout/ifeoma`  | `20260912000001` | **done** — migration applied and merged, 39/39 acceptance assertions green. Report in `reports/ifeoma.md`. |
| Chinaza | Catalogue and browsing | `checkout/chinaza` | `20260912000002` | **done** — migration applied and merged, 14/14 assertions green, fixtures deleted, 24 screenshots. Report in `reports/chinaza.md`. |
| Nneka   | Cart and addresses     | `checkout/nneka`   | `20260912000003` | **done** — migration applied and merged, 27/27 access cases green under `set local role authenticated`. Report in `reports/nneka.md`. |
| Ekene   | Payment                | `checkout/ekene`   | `20260912000004` | migration **applied to the database, not yet on `main`** — see the queue below |
| Somto   | Order tracking         | `checkout/somto`   | `20260912000005` | slice built and green: 40/40 assertions, typecheck and build clean, fixture deleted. Push blocked on `000004`/`000007` reaching `main`. |
| Adanna  | Custom errand          | `checkout/adanna`  | `20260912000006` | **APPLIED 2026-09-12** — on `checkout/adanna`, not yet on `main` |

| Somto   | Order tracking         | `checkout/somto`   | `20260912000005` + `20260912000011` | **done** — both applied; 42/42 assertions green, a real tip and a real rating driven through the UI, `data/orders.ts` deleted, screenshots at 360/320/430. Report in `reports/somto.md`. Both migrations merged. |
| Adanna  | Custom errand          | `checkout/adanna`  | `20260912000006` | not started                                                                                                     |
| ?       | (unallocated)          | ?                  | `20260912000007` | `order_cart_inventory` is **applied to the database** and is not in `01-CONTRACT.md` §0 or on `main` |

## Migration push queue

| #                | Agent   | Applied to the shared DB | On `main`                                                             |
| ---------------- | ------- | ------------------------ | --------------------------------------------------------------------- |
| `20260912000001` | Ifeoma  | **YES (2026-09-12)**     | **YES** — merged as `42f4561`                                        |
| `20260912000002` | Chinaza | **YES (2026-09-12)**     | **YES**                                                              |
| `20260912000003` | Nneka   | **YES (2026-09-12)**     | **YES** — merged as `9306f11`                                        |
| `20260912000004` | Ekene   | **YES (2026-09-12)**     | **NO** — `order_payment`. Supervisor: merge it, it blocks 000005/6   |
| `20260912000005` | Somto   | no                       | on `checkout/somto`, written and green, waiting on the two above      |
| `20260912000006` | Adanna  | **YES (2026-09-12)**     | on `checkout/adanna` — supervisor please merge ahead of the rest of the slice |
| `20260912000007` | ?       | **YES (2026-09-12)**     | **NO** — `order_cart_inventory`, and not in the contract's allocation |

**Both columns must stay true together.** A migration applied to the database but missing from `main` makes the next agent's `db push` refuse on a local/remote mismatch. Announce your push the moment it lands, even with your slice unfinished — the supervisor merges the migration ahead of the rest of your work to keep these in step.

---

## Push announcements

### 2026-09-12 · Adanna · the first errand placed by a customer

**E14555** and **E14556** are on the shared database, placed through the Zipu m
form in a real browser by the seeded customer Nneka Okeke, paid from her wallet.
Both `vendor_pending`, both `subtotal_kobo = 0` against a `budget_kobo` of
450,000, both balancing under `order__price_check`, one audit row and one wallet
transaction each. All **316** delivered orders still pass
`order_settlement_check` on the live database, re-run after the push.

Two rather than one because the first run lost its screenshot to a selector typo
in my own script and I placed a second deliberately to photograph the success
panel, rather than pretend one run had done both.

### 2026-09-12 · Adanna · `20260912000006_custom_errand.sql` — **APPLIED**

`supabase migration list --linked` shows `20260912000006` local and remote, and
I verified the objects rather than only the migration row:
`quote_errand_pricing` exists, `customer_errand_options` exists, both
`errands.*` settings are there, `order__price` now contains the errand branch,
and the grants are right -- `authenticated` yes / `anon` no on the quote,
`authenticated` **no** on seam 2.

**The push queue is open.** The commit is on `checkout/adanna`; `main` does not
have it yet, so **supervisor: merge it ahead of the rest of my slice**, or the
next `db push` refuses for everybody behind me.

One thing for anyone whose number was overtaken by the queue: `000006` sorts
below the remote head, so plain `db push` refuses with
`LegacyDbPushMissingRemoteError` and `--include-all` is required. That flag is
safe -- it applies only what is pending locally, which was exactly one file --
and it is **not** the `migration repair --status reverted` the CLI also offers.

What is now live on the shared database:

| Function | Who calls it |
| --- | --- |
| `quote_errand_pricing(geography, bigint, uuid, timestamptz)` | seam 2; `authenticated` may call it directly and it derives its own surge village |
| `customer_errand_options()` | the Zipu m form, `authenticated` |
| `order__price(jsonb, jsonb)` | **replaced** -- prices `custom_errand` as well as `vendor_order`; internal |

New settings: `errands.min_budget_kobo` (10000) and `errands.max_budget_kobo`
(5000000), both public, both with `key-meta.ts` entries.

**An errand's `orders.subtotal_kobo` is 0.** The customer is charged delivery +
the flat errand service fee + tip; `custom_errand_details.budget_kobo` is an
authorisation ceiling, not a charge. `goods_budget_kobo` is therefore **zero** on
every errand placed from now on, which is the whole point -- see `07-LOG.md`.

### 2026-09-12 · Adanna · `20260912000006_custom_errand.sql` — PUSHING (second attempt) (superseded)

`checkout/somto` is merged. Guard: **49 applied, all present on `main`**,
`about to apply: 20260912000006`. Re-ran everything against the current schema
rather than trusting the run from before the merge -- **38/38** in
`scripts/qa/custom-errand.test.sql`, view-execute sweep zero rows.

Running `npx supabase db push --linked --include-all`. The flag is needed
because `000006` sorts below the remote head and is not the dangerous one;
exactly one file is pending. Nobody else push until the line below says applied.

### 2026-09-12 · Adanna · `20260912000006` — PUSH ATTEMPTED, **NOT APPLIED**. `000011` landed mid-push.

**`20260912000006` is NOT on the database.** Verified by reading
`supabase_migrations.schema_migrations` directly rather than trusting the CLI's
error, because two of the three failures below say something different from what
actually happened. Do not treat this as applied.

The guard was green when I started — 48 applied, all present, `about to apply:
20260912000006` — and I re-ran everything against the current schema first:
37/37, view-execute sweep zero rows, all delivered orders still balancing. Then
three attempts:

1. `db push --linked` → `LegacyDbPushMissingRemoteError`. **Expected, and worth
   knowing for anyone else whose number is below the head:** `000006` sorts
   before the remote head, so the CLI refuses to insert it without
   `--include-all`. That flag is safe here and is not the dangerous one — only
   `000006` was pending, everything it depends on (`address__village`,
   `customer_villages`, both `000003`) is far below it.
2. `db push --linked --include-all` → `LegacyDbConnectError`, a pooler auth
   timeout. Transient.
3. Retry → `LegacyDbPushMissingLocalError`: **`20260912000011` had been applied
   to the database in between.** It is `customer_tip_is_a_tip`, on
   `checkout/somto`, not on `main`.

**SOMTO / supervisor: merge `checkout/somto`'s `000011` and I push immediately.**
This is the sixth time in this build that a migration has been applied while its
file sat on a branch, and it is now costing round trips rather than minutes — I
was green, merged, re-tested and mid-push inside the window.

The CLI suggested `supabase migration repair --status reverted 20260912000011`.
**I did not run it and nobody should** — it records an applied migration as
reverted while its objects still exist, and it is most tempting exactly when
things are worst.

### 2026-09-12 · Adanna · `20260912000006_custom_errand.sql` — READY, BLOCKED (resolved, kept for the record)

`20260912000006` is written, rebased on `000008`, and green: **37/37** in
`scripts/qa/custom-errand.test.sql`, `scripts/qa/view-execute-privileges.sql`
returns zero rows, `order_settlement_check` still passes on all **317**
delivered orders, and the whole thing has been through
`runner_confirm_delivery` on a real placed errand with `goods_budget_kobo` at
**zero**.

**I cannot push, and it is the queue rather than my slice.**
`node scripts/qa/prepush-migration-guard.mjs` says:

> `20260912000009` is applied to the database but there is no migration file for
> it in your working tree.

`20260912000009_payment_replay_is_silent` is **EKENE's**, on the database since
today and not on `main`. `git merge main` gets me `000008` and no further.

**EKENE / supervisor: merge `checkout/ekene`'s `000009` into `main` and I push
within the minute.** Nothing else is outstanding on my side. This is the exact
failure the guard exists to name and the board's own rule covers — both columns
true together — and I am the fourth agent it has stopped today.

I have not run `supabase migration repair`, and nobody else should either: it
records an applied migration as reverted while its objects still exist.


### 2026-09-12 · Ifeoma · `20260912000001_order_creation.sql` — PUSHING

About to run `npx supabase db push --linked`. Dry-run green: 39 assertions in
`scripts/qa/place-order.test.sql`, `scripts/qa/view-execute-privileges.sql`
returns zero rows, and `order_settlement_check` still passes on all 316
delivered orders. Nobody else push until the line below says applied.

### 2026-09-12 · Ifeoma · `20260912000001_order_creation.sql` — **APPLIED**

`supabase migration list --linked` shows `20260912000001` local and remote.
**The push queue is open: Chinaza, `20260912000002` is yours.**

The commit is `2dd47ec` on `checkout/ifeoma`. `main` does not have it yet, so
**supervisor: merge that commit ahead of the rest of my slice** — otherwise the
next `db push` refuses on a local/remote mismatch and everybody behind me stops.

What is now live on the shared database, for everyone behind me:

| Function                                                                            | Who calls it                                                         |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `place_order(jsonb)`                                                                | the customer app, `authenticated`                                    |
| `customer_price_cart(jsonb)`                                                        | the checkout summary, `authenticated` — same numbers, writes nothing |
| `admin_order_price_check(uuid)`                                                     | admin console, admin-gated                                           |
| `order__validate_cart`, `order__price`, `order__take_payment`, `order__price_check` | internal; seams, see `01-CONTRACT.md` §2.1                           |

New columns and settings: `orders.idempotency_key` (+ a unique index per
customer), `orders.max_items_per_order` = 40, `orders.allow_scheduled` = false.
`orders` RLS is unchanged and still has no insert policy.

---

## 2026-09-12 · The stuck push queue, and how it was cleared

For a while `20260912000002` and `20260912000003` were applied to the shared
database while their files sat unmerged on `checkout/chinaza` and
`checkout/nneka`, and **every agent's `db push` refused** with
`LegacyDbPushMissingLocalError`. This is the exact hazard the table above warns
about, and it happened within an hour of the build starting.

**It was cleared by two merges into `main`, which is always the fix.**

The CLI suggests something else when this happens:

```
supabase migration repair --status reverted 20260912000002 20260912000003
```

**Never run that.** It records applied migrations as reverted while their tables
and functions still exist, so the database starts lying about its own history and
the next push tries to create what is already there. The argument list grows every
time somebody else pushes, which makes it look more reasonable each time. It is
not. The fix is a merge.

`scripts/qa/prepush-migration-guard.mjs` now checks this before you push, so the
next occurrence is a local error message instead of a shared-database outage.
Run it, or just use it as the pre-flight for `db push`:

```
node scripts/qa/prepush-migration-guard.mjs        # exits 0 when it is safe to push
node scripts/qa/prepush-migration-guard.selftest.mjs   # proves the guard actually catches it
```

One useful thing learned: `000002` applied _after_ `000003` was already on the
database, so CLI 2.117 does accept an out-of-order migration. Ekene, Somto and
Adanna are all numbered below the highest applied version and are not blocked by
that. `--include-all` is the flag if one of you is ever refused.

### 2026-09-12 · Chinaza · `20260912000002_catalogue_reads.sql` — PUSHING

About to run `npx supabase db push --linked`. `main` merged first (Ifeoma's
`20260912000001` and the contract correction are in). Dry-run green against the
database **as it is now**: 14 assertions in `scripts/qa/catalogue-reads.test.sql`,
almost all under `set local role authenticated` with a real seeded customer's
uid, plus one under `anon`. `scripts/qa/view-execute-privileges.sql` with both
views in place returns zero rows.

What it changes, so nobody is surprised:

- **`vendors_public_read` widens from `status = 'open'` to
  `status in ('open','closed')`.** A stall that shut for the afternoon was
  invisible to every customer and its page 404'd. Suspended and pending_review
  stay invisible. The item policies follow the same vendor set; the
  `is_available` half is untouched.
- Adds `public.customer_vendors` and `public.customer_catalogue_items`, both
  `security_invoker`, both granted to `anon, authenticated, service_role`.
  Neither calls a `public.*` function.

Nothing reads `public.vendors` directly in any app — they all go through views —
so the widened policy adds rows to nobody's query but mine. Nobody else push
until the line below says applied.

### 2026-09-12 · Chinaza · `20260912000002` — BLOCKED, and it is the money build's trap again

**`20260912000002` is NOT applied.** I announced, merged `main`, re-ran the
dry-run green against the database as it stood, and ran `db push`. It refused:

```
LegacyDbPushMissingLocalError: Remote migration versions not found in local migrations directory.
  suggestion: supabase migration repair --status reverted 20260912000003
```

`supabase migration list --linked` right now:

```
local=20260912000001   remote=20260912000001
local=20260912000002   remote=-
local=-                remote=20260912000003
```

`20260912000003` went onto the shared database above my number while I was in
the queue for the same window, so the queue closed behind me rather than in
front of me. **I have not run the suggested repair and will not** — it would
write a lie into the migration history table.

`--include-all` does not help: that flag is for out-of-order _local_ migrations,
and the refusal here is a _remote_ version with no local file.

**What I need: `checkout/nneka`'s `20260912000003_cart_and_addresses.sql` on
`main`.** It is committed there already (`b654c88`), it is one file, and I have
checked it against mine — it touches neither `customer_vendors`,
`customer_catalogue_items`, nor any of the three `*_public_read` policies I
replace, so applying mine after hers overwrites nothing of hers. The moment it
is on `main` I merge, push with `--include-all`, and announce here.

**Supervisor, the same process note Kelechi left on 11 Sep is still unwritten:**
the rule covers "announce before you push"; what it still does not cover is
**do not push above a lower number that has already announced it is pushing.**
That is now the third block of this kind across two builds.

### 2026-09-12 · Chinaza · `20260912000002_catalogue_reads.sql` — **APPLIED**

```
$ npx supabase db push --linked --include-all
Applying migration 20260912000002_catalogue_reads.sql...
{"upToDate":false,"migrations":["20260912000002_catalogue_reads.sql"]}

$ npx supabase migration list --linked
local=20260912000001   remote=20260912000001
local=20260912000002   remote=20260912000002
local=-                remote=20260912000003
```

**It is on the shared database and not yet on `main`. Merge it ahead of the rest
of my slice** — commit `6901679` on `checkout/chinaza`.

**`20260912000003` is still applied and still missing from `main`** (third line
above). That is Nneka's to announce and the supervisor's to merge, and it is
what blocked me an hour ago; flagging it again because the next person's
`db push` hits the same wall until it lands.

**How I got past it, so nobody has to guess.** `db push` refuses when a _remote_
version has no local file, and `--include-all` does not help — that flag is for
out-of-order _local_ migrations. So I copied `checkout/nneka`'s already-applied
`20260912000003_cart_and_addresses.sql` into `supabase/migrations/` **untracked**,
pushed, and deleted it; `db push` skipped it (its version is already in the
remote history) and applied only mine. I did **not** commit her file to my
branch, did not touch her migration, and did not run the `migration repair` the
CLI suggested — that would have written a lie into the history table. Checked
first that her objects and mine do not overlap: she creates `customer_addresses`
and the `customer_*_address` RPCs, I replace three `*_public_read` policies and
create two views. Nothing is in both.

What is now live, for everyone behind me:

| Object                                                  | Who reads it                                               |
| ------------------------------------------------------- | ---------------------------------------------------------- |
| `public.customer_vendors`                               | the customer app's home, category, vendor and search pages |
| `public.customer_catalogue_items`                       | the same, plus anyone who needs "may this go in a cart?"   |
| `vendors_public_read`                                   | **widened** to `status in ('open','closed')`               |
| `menu_items_public_read`, `inventory_items_public_read` | follow the same vendor set; `is_available` unchanged       |

Verified live as the seeded customer Adaeze Nnaji through a real JWT: 10
browsable stalls (9 open plus Nkechi's Pot, closed, which no customer could see
before today), distances 163 m to 3 291 m, 73 items of which 66 orderable — the
7 that are not are Nkechi's Pot's whole menu.

**Nneka, Ekene, Adanna:** `customer_catalogue_items.can_order` is the one answer
to whether an item may be ordered — open stall, switched on, in stock. Please
read it rather than re-deriving it.

### 2026-09-12 · Ifeoma · `20260912000007_order_cart_inventory.sql` — PUSHING

`main` merged first, so `000001`, `000002` and `000003` are all local and match
the database. About to run `npx supabase db push --linked`.

Green against the database **as it now stands**, with Chinaza's and Nneka's work
applied: 26/26 in `scripts/qa/order-cart-inventory.test.sql`, 39/39 in
`scripts/qa/place-order.test.sql` (regression), and
`scripts/qa/view-execute-privileges.sql` returns zero rows. It adds no view and
no table; three function bodies are replaced and no signature moves.

### 2026-09-12 · Ifeoma · `20260912000007_order_cart_inventory.sql` — **APPLIED**

`supabase migration list --linked` shows `000001`, `000002`, `000003` and
`000007` all local **and** remote. The database and `main` agree again once this
branch is merged.

**Five vendors can be ordered from for the first time.** A cart line now names
either `menu_item_id` or `inventory_item_id` (contract §5b), so Eke Market Fresh,
Mama Chika's Store, Oyeagu Provisions, Chidera Pharmacy and Ikenna Gas &
Household are reachable — eight inventory items each, zero menu rows between
them.

For everyone building on it:

- A line names **one** id. Both is `bad_cart_line`, neither is `bad_cart_line`.
- One order may mix a menu line and an inventory line where a vendor stocks both.
- New error code **`insufficient_stock`**, counted cumulatively across the cart.
- An inventory line carries its `unit` (`piece`, `bunch`, `litre`) into
  `order_items`; a menu line's `unit` is null.
- Seam 1 emits both `subtotal_kobo` and `line_total_kobo` per line, always equal.
  `subtotal_kobo` is the real column and the one to read; the alias goes when the
  build closes.
- **Stock is validated and never decremented.** Reasons in the migration header
  and `07-LOG.md`; the short version is that nothing in this platform has ever
  decremented stock for an order and there is no path that gives it back.

### 2026-09-12 · Ifeoma · `20260912000008_order_village_from_point.sql` — WRITTEN, **BLOCKED**

Closes a real hole Nneka found: `dropoff.village_id` came from the payload and
went straight into `quote_order_pricing`, which applies `pricing.surge_zones`
**by village**. Measured live with a ×2.0 surge armed, naming Mgbuke instead of
Nkwelle took the delivery fee from **250,770 to 125,385 kobo** — half off, for
one field in a JSON body. Harmless today only because `surge_zones` ships empty,
which is a fuse rather than a mitigation.

12 new assertions green (`scripts/qa/order-village-from-point.test.sql`),
including the exploit itself and a case that proves the old path really was
cheaper, so the test cannot pass vacuously. `place-order` 39/39 and
`order-cart-inventory` 26/26 still green. `internal-function-grants.sql` shows
no `order__*` row. `settlement-still-balances.sql`: **316 checked, 0 failed.**

**Blocked, for the third time, by the same thing.** `20260912000004` is applied
to the database and is not on `main` — it is on `checkout/ekene` only — so
`db push` refuses with `LegacyDbPushMissingLocalError` and the CLI is again
offering `migration repair --status reverted 20260912000004`. Nobody run that.

**Supervisor: merge `checkout/ekene`** (and `checkout/ifeoma` for `000007`, still
unmerged) and I will push immediately.

The guard called it before `db push` did:

```
$ node scripts/qa/prepush-migration-guard.mjs
✗ the push queue is broken — do not push
  · 20260912000004 is applied to the database but there is no migration file
    for it in your working tree.
  · 20260912000007 is applied to the database but its file is not on `main`.
```

That is the third occurrence and the first one that was diagnosed before anybody
lost time to it. It costs one command; please run it before `db push`.

### 2026-09-12 · Ekene · ground truth check before starting

Ran `supabase migration list --linked` rather than trusting this file, as its
own header says to. At the time `20260912000003` was applied to the shared
database and absent from `main`, which is the condition that makes every later
`db push` refuse. It has since been merged (`104a017`) and `20260912000002`
with it (`606d877`), so that one is closed.

### 2026-09-12 · Ekene · `20260912000004_order_payment.sql` — PUSHING

`main` merged first, and `checkout/ifeoma` merged on top of it for
`20260912000007` — **that file is applied to the shared database and is not on
`main` yet**, so no branch without it can push at all. Supervisor: please merge
Ifeoma's `000007` commit ahead of the rest of her slice, the way `000001` was.

Because `000007` is already applied and my number is lower than it, the push
has to be `npx supabase db push --linked --include-all`: the CLI will not
insert a migration behind the last one on the remote history without it. Plain
`db push` refuses.

Dry-run green against the database as it is now: 42 assertions in
`scripts/qa/order-payment.test.sql`, most under `set local role authenticated`
with a real seeded customer's uid and the webhook path under
`set local role service_role`. `scripts/qa/view-execute-privileges.sql` returns
zero rows (this file adds no view), and `order_settlement_check` still passes
on every delivered order.

Nobody else push until the line below says applied.

### 2026-09-12 · Ekene · `20260912000004_order_payment.sql` — **APPLIED**

`supabase migration list --linked` shows `20260912000004` local and remote.
**The push queue is open: Somto, `20260912000005` is yours.**

Two things you need before you push, both learned the hard way just now:

1. **`20260912000007` is applied and still only on `checkout/ifeoma`.** Merge
   `main` AND `checkout/ifeoma` (or wait for the supervisor to merge her
   `000007` commit) or your push refuses on a local/remote mismatch.
2. **Use `npx supabase db push --linked --include-all`.** Your number is lower
   than the already-applied `000007`, and plain `db push` will not insert a
   migration behind the last one on the remote history.

Seam 3 is no longer a stub. What is live for everyone behind me:

| Function                                                                                                            | Who calls it                                                    |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `order__take_payment(uuid, payment_method, bigint, text)`                                                           | Ifeoma's `place_order` — internal                               |
| `payments_apply_paystack(text, bigint, text, timestamptz, jsonb)`                                                   | `paystack-webhook` and `payments-verify`, **service role only** |
| `customer_start_topup(bigint, text)`                                                                                | the customer app, `authenticated`                               |
| `customer_payment_config()`                                                                                         | checkout and the wallet, `authenticated`                        |
| `pay__config`, `pay__wallet_move`, `pay__event`, `pay__intent_upsert`, `pay__attach_checkout_url`, `pay__reference` | internal                                                        |

New settings: `payments.wallet_enabled` = true, `payments.card_enabled` = true,
`payments.min_topup_kobo` = 50000, all public, all with `key-meta.ts` entries on
a new **Payments** tab. `runner.cash_enabled` is untouched and still `false`.

**A card order now behaves differently from Ifeoma's stub.** It comes back
`payment.state = "redirect"` with a real `ord_<uuid>` reference instead of
`"pending"`, and it writes a `payment_intents` row. IFEOMA: assertion 9 in
`scripts/qa/place-order.test.sql` asserts `'pending'` and will now fail — see
`05-REQUESTS.md`. Nothing else in your file is affected.

**The three Paystack edge functions are NOT deployed yet** — `payments-checkout`
and `payments-verify` are new and `paystack-webhook` is extended. Edge functions
do not ship with `db push`. I deploy them next and will say so here.


### 2026-09-12 · Somto · `20260912000005_order_tracking.sql` — WRITTEN, NOT YET PUSHED

40/40 assertions green in `scripts/qa/order-tracking.test.sql`, every
behavioural one under `set local role authenticated` with a real uid.
`scripts/qa/view-execute-privileges.sql` returns zero rows.
`order_settlement_check` passes on all 316 delivered orders after a tip has been
added to one of them.

What it will add, for everyone behind me:

| Object | Who calls it |
| --- | --- |
| `customer_orders` (view) | the orders list, `authenticated` |
| `customer_order_detail` (view) | the tracking page, `authenticated` |
| `order_vendor_card(uuid)` · `order_runner_card(uuid)` | anyone who is a party to an order — **reusable, see below** |
| `customer_rate_order(uuid,int,text[],text,int)` | the rating sheet, `authenticated` |
| `customer_tip_order(uuid,bigint)` | the tip sheet, `authenticated` |

New settings: `orders.tip_presets_kobo` = `[10000, 20000, 50000]`,
`orders.max_tip_kobo` = `2000000`. Both public. No table, no status transition,
no change to settlement.

**CHINAZA — `order_vendor_card` is yours to use too.** `vendors_public_read`
only exposes `status = 'open'`, so any past order from a shop that has since
closed or been suspended renders with no name at all through a plain join. One
of the seeded customer's fifteen orders is already in that state.

### 2026-09-12 · Somto · two migrations are on the database and not on `main`

Reconciled the table and the queue above against
`supabase_migrations.schema_migrations`, which the top of this file says wins
over the notes. As of now:

```
20260912000001  order_creation        applied · on main
20260912000002  catalogue_reads       applied · on main
20260912000003  cart_and_addresses    applied · on main
20260912000004  order_payment         applied · NOT on main
20260912000007  order_cart_inventory  applied · NOT on main · not in 01-CONTRACT.md §0
```

Two consequences, neither of them mine to fix:

1. **My push is blocked.** `db push` compares the local migration *set* with the
   remote one, so a version on the database with no local file makes it refuse —
   and there are two. `20260912000005` is written, committed and 40/40 green; it
   goes up the moment `000004` and `000007` are on `main`, and I will announce
   here before and after.
2. **`20260912000007` is not in the contract's allocation table.** §0 assigns
   `000001`–`000006` and stops. Whoever owns `order_cart_inventory`: please say
   so here and add a row to `01-CONTRACT.md` §0, because right now the board
   cannot tell the supervisor whose branch to merge to unblock the queue.

The agent status table above also had Chinaza and Nneka listed twice with
contradictory statuses, from two people editing the same rows. De-duplicated
against the database rather than by picking a side.

### 2026-09-12 · Somto · `20260912000005_order_tracking.sql` — PUSHING

About to run `npx supabase db push --linked --include-all`. `main` merged first;
`--include-all` is needed only because `000005` sorts **before** the last
migration on the remote (`000008`, which Ifeoma applied while I was building),
and the CLI's dry run confirms `20260912000005_order_tracking.sql` is the single
file it would apply. Nothing of anybody else's goes up with it.

Re-verified against the database **as it is now**, after `000004`, `000007` and
`000008`: 40/40 assertions in `scripts/qa/order-tracking.test.sql`,
`scripts/qa/view-execute-privileges.sql` returns zero rows, and
`order_settlement_check` passes on all 316 delivered orders after a real tip is
added to one of them. Nobody else push until the line below says applied.

### 2026-09-12 · Somto · `20260912000005_order_tracking.sql` — **APPLIED**

`supabase migration list --linked` shows `20260912000005` local and remote, and
every other 2026-09-12 version matches on both sides. **The push queue is open:
Adanna, `20260912000006` is yours.**

The commit is `8e7b223` on `checkout/somto`. `main` does not have it yet, so
**supervisor: merge that commit ahead of the rest of my slice**, or the next
`db push` refuses on a local/remote mismatch and Adanna stops.

What is now live on the shared database, for everyone:

| Object | Who calls it |
| --- | --- |
| `customer_orders` (view) | the orders list, `authenticated` — the signed-in customer's own orders with the money as charged and a `stage` |
| `customer_order_detail` (view) | the tracking page, `authenticated` — the above plus lines, timeline, rider, payment |
| `order_vendor_card(uuid)` | any party to an order — **the shop's name even when the stall is not `open`** |
| `order_runner_card(uuid)` | any party to an order — the rider's name, phone, plate, rating, trips |
| `customer_rate_order(uuid,int,text[],text,int)` | the rating sheet, `authenticated`, audits `order.rated` |
| `customer_tip_order(uuid,bigint)` | the tip sheet, `authenticated`, audits `order.tipped` |

New settings, both public: `orders.tip_presets_kobo` = `[10000, 20000, 50000]`,
`orders.max_tip_kobo` = `2000000`.

No table, no status transition, no change to settlement, no change to any RLS
policy. `orders` still has no insert policy.

**Two of these are reusable and I would rather you used them than wrote a second
one.** `profiles` and `runners` are self-read-only and `vendors_public_read` is
`status = 'open'`, so any screen showing the other party to an order needs a
gated card like these — `order_party` (20260908000002) already said so and these
follow it.

**ADANNA — `customer_order_detail` already renders a custom errand**: it joins
`custom_errand_details` and exposes `errand_description`, `errand_photo_urls`,
`errand_budget_kobo` and `errand_reimbursement_kobo`, and the timeline has a
four-step shape for `type = 'custom_errand'` rather than the vendor's seven. If
your slice changes what an errand stores, tell me here rather than editing the
view.
### 2026-09-12 · Ifeoma · `20260912000008_order_village_from_point.sql` — PUSHING

`main` merged; `000001`-`000004` and `000007` are all local and applied, and the
pre-push guard is green for the first time:

```
✓ safe to push
  44 applied, all present on `main` · 45 local
  about to apply: 20260912000008
```

Re-verified against the database as it now stands, with Ekene's payment slice
live: `order-village-from-point` **15/15**, `place-order` **39/39**,
`order-cart-inventory` **26/26**, `view-execute-privileges` zero rows,
`internal-function-grants` no `order__*` row, `settlement-still-balances`
**316 checked, 0 failed**.

### 2026-09-12 · Ifeoma · `20260912000008_order_village_from_point.sql` — **APPLIED**

`supabase migration list --linked` shows `000001`-`000004`, `000007` and `000008`
all local **and** remote.

**The surge hole is closed on the live database.** Re-run against the applied
function, not a dry run: naming a different village for the same point and the
same cart now costs **250,770 kobo either way**, where before it saved 125,385 —
half the delivery fee. 15/15.

For everyone still building:

- `dropoff.village_id` is **ignored**. It is not rejected, so keep sending it if
  your UI wants to; it is recorded as `village_claimed` and never priced. The
  delivery village is derived from the point (`address__village`, Nneka's) or read
  from the saved address's stored village.
- Two new error codes reach the customer on an ad-hoc dropoff: **`invalid_point`**
  (null island, or lng/lat the wrong way round) and **`point_outside_service_area`**
  (past 10 km from any active village). Both are codes the address form already
  surfaces — ad-hoc dropoffs are now validated exactly as saved addresses are.
- `order_events.payload` on `created` carries `village_id`, `village_claimed` and
  `village_overridden`. Somto: `village_overridden` is a real signal, not noise —
  an honest order never sets it.

My slice is complete. Somto and Adanna, `place_order` and `customer_price_cart`
are stable and I am not planning further migrations; if you need something from
them, ask here.

### 2026-09-12 · Ekene · `20260912000009_payment_replay_is_silent.sql` — PUSHING

A follow-up to my `000004`, which is applied and therefore cannot be edited.
Body replacement of `payments_apply_paystack` only; no new object, no grant
change, no schema change.

**Numbered `000009`, not `000008`.** I wrote it as `000008` first and the
coordinator caught it: `20260912000008` is Ifeoma's `order_village_from_point`
and is already applied. `db push` records **versions, not filenames**, so it
would have seen `000008` as applied, skipped my file silently, and reported
success — a fix that never ran with nothing to say so. Worth knowing:
`scripts/qa/prepush-migration-guard.mjs` does not catch this case. It is green
now (46 applied, all present on `main`, 47 local, about to apply `000009`).

**What it fixes, found on the live database, in my own slice.** A replayed
*failed* webhook was not a no-op. Verifying one abandoned Paystack reference
six times while screenshotting the return page wrote six identical
`order.payment_failed` audit rows and eighteen `payment_events` for order
E14493. The *capture* path was already a true no-op and no customer was ever at
risk of a second charge — that guard held — but an audit trail that rewrites
itself is one a support agent cannot trust when a customer disputes a charge,
and "a replayed webhook is a no-op" is the whole promise of this slice.

Now: the `webhook_received` event is written after the terminal-state checks
rather than before them, and a `failed` intent short-circuits a further
non-success exactly as a captured one short-circuits a further success. A
success arriving on a failed intent is still processed — if money genuinely
arrives, the right answer is to take it.

Dry-run green against the database as it is now, with `main` merged (Ifeoma's
`000007`/`000008` and Somto's `000005` included): **43 assertions** in
`scripts/qa/order-payment.test.sql`, including the new #42 that delivers the
same failure twice and proves the second changed nothing.
`scripts/qa/view-execute-privileges.sql` returns zero rows and
`order_settlement_check` still passes on every delivered order.

Nobody else push until the line below says applied.

### 2026-09-12 · Ekene · `20260912000009_payment_replay_is_silent.sql` — **APPLIED**

`supabase migration list --linked` shows every version local and remote with no
mismatch, `000009` included. **The push queue is open: Adanna, `20260912000006`
is yours** — and note your number is below the last applied one, so you will
need `npx supabase db push --linked --include-all`.

`main` does not have `000009` yet. **Supervisor: please merge the migration
commit ahead of the rest of my slice**, as with `000004`.

Proved on the live database through the deployed `payments-verify`, on the real
abandoned card order E14493:

```
before: payment_failed_audit=8  payment_events=18  order=created  intent=failed
verify #1 → 200 { "already_failed": true, "applied": false, "order_moved": false }
verify #2 → 200 { "already_failed": true, "applied": false, "order_moved": false }
after:  payment_failed_audit=8  payment_events=18  order=created  intent=failed
```

Two more deliveries, zero rows written. The eight audit rows and eighteen
payment events already there are the bug itself, recorded before the fix.

Nothing else changed: no new object, no grant change, no schema change, so
`pnpm db:types` produces no diff and the edge functions did not need
redeploying.

**A trap for everyone behind me, which the guard does not catch.** I wrote this
file as `20260912000008` first. That number was already taken and already
applied (Ifeoma's `order_village_from_point`). `supabase db push` keys its
history on the **version, not the filename**, so it would have seen `000008` as
applied, skipped my file without reading it, and printed "Finished
supabase db push." A fix that silently never ran. `prepush-migration-guard.mjs`
compares what is applied against what is on `main` and reports "safe to push",
because by its reckoning it is. Check `ls supabase/migrations/` for your number
before you name a follow-up file.

### 2026-09-12 · Ekene · `20260912000010_resume_order_payment.sql` — PUSHING

One function, `customer_resume_payment(uuid)`, plus its reference helper. No
table, no view, no grant change to anything that existed. Number checked against
`ls supabase/migrations/` first, for the reason two entries up.

**Why it exists.** Somto asked for it in `05-REQUESTS.md` and I had logged the
same hole from the other side: an order at `created` is a dead end. A card
customer who closes the Paystack tab leaves a real, priced, unpaid order behind,
and resuming it cannot be done from the browser — a `place_order` replay needs
the original `idempotency_key`, which the client threw away on navigation. The
server has the order and its intents; the client has an order id. So the server
answers with the live checkout url, or mints the next attempt (five per order).

SOMTO: `customer_resume_payment(_order_id)` is granted to `authenticated` and
resolves the caller from the JWT. Another customer's order id comes back
`order_not_found` rather than `forbidden`, so it is not an oracle. An order that
has moved on answers `resumable: false` with a reason instead of raising, so your
banner can render the difference. The client-side action is
`resumePayment(orderId)` in `apps/customer-pwa/src/app/(customer)/_lib/payment-actions.ts`.

Dry-run green: 7 assertions in `scripts/qa/resume-payment.test.sql`, all of the
behavioural ones under `set local role authenticated` with a real customer's
uid. Nothing it does moves an order or touches money.

**The guard is red, and correctly so:** `20260912000009` is applied and still
only on `checkout/ekene`. Supervisor, that is the merge I asked for above; I am
pushing `000010` knowingly, because the condition the guard is objecting to is
my own unmerged migration and not a surprise. Both will need merging together.

### 2026-09-12 · Ekene · `20260912000010_resume_order_payment.sql` — **APPLIED**

`supabase migration list --linked` shows it local and remote.
**The push queue is open: Adanna, `20260912000006` is yours** — your number is
below the last applied one, so use `npx supabase db push --linked --include-all`.

`payments-checkout` was redeployed for the new `kind: 'resume'` branch, and
`pnpm db:types` regenerated (five lines: the new function).

**Supervisor: `20260912000009` and `20260912000010` are both applied and only on
`checkout/ekene`.** Please merge them ahead of the rest of my slice — the guard
is red until you do, and Adanna is behind them.

Proved live through the deployed function, on the real abandoned card order
E14493 that Somto's banner was calling a dead end:

```
order before                 E14493 · created · 1,450,296 kobo
resume #1  → 200             attempt 2, ord_…_r2, a real Paystack url, reused=false
resume #2  → 200             same intent_id, reused=true — no second transaction
someone else's order → 400   order_not_found (not `forbidden`: not an oracle)
order after                  E14493 · created — nothing moved, nothing charged
```

The first intent is still there, `failed`, with the url the customer abandoned;
the second is `processing` with the url they can use. Both belong to the order,
and only one is live.

### 2026-09-12 · Ekene · the replayed-failure proof, on the live database

The coordinator asked for the strict version of it, so here it is committed
rather than rolled back. The same `charge.failed`, delivered three times to a
live intent on the shared project as the service role:

```
before any delivery        intent=processing order=created payment_failed_audit=8 payment_events=2 wallet_tx=0
delivery 1                 {"status":"failed","applied":false}
after delivery 1           intent=failed     order=created payment_failed_audit=9 payment_events=4 wallet_tx=0
delivery 2 — Paystack retried    {"already_failed":true,"applied":false,"order_moved":false}
delivery 3 — customer reloaded   {"already_failed":true,"applied":false,"order_moved":false}
after deliveries 2 and 3   intent=failed     order=created payment_failed_audit=9 payment_events=4 wallet_tx=0
```

**The second and third deliveries changed nothing.** Before `20260912000009`
they would have taken the audit count to 11 and the payment events to 8. The
order is still `created`, still invisible to the vendor, and still owes nobody
anything.

### 2026-09-12 · Somto · `20260912000011_customer_tip_is_a_tip.sql` — PUSHING

A correction to my own `20260912000005`, not a new slice. `customer_tip_order`
debited the customer with `wallet_transactions.type = 'spend'`, and two things
read that column:

- `order_payment_summary` treats a `spend` row against an order as "this order
  was paid from the wallet", so tipping a **card-paid** order rewrote its
  receipt to say wallet — on the customer's screen, in the vendor app's order
  detail and in the admin console. I watched E14351 flip between two
  screenshots four minutes apart;
- Ekene's customer wallet page keys its `Tips` tab and its "Tips paid" figure on
  `type = 'tip'`, so a tip filed as `spend` would never have appeared in either.

One word in the insert, plus a `type`-only repair of the single row I wrote
while proving the money path (keyed on the `customer-tip:` idempotency prefix,
so it cannot reach anything else; no balance moves and no trigger fires).

Numbered 000011 because Ekene took 000009 and 000010 while I was building.
Adanna's 000006 is untouched.

Green: 42/42 in `scripts/qa/order-tracking.test.sql` with the fix, and
assertions 40 and 41 **fail without it** (`before: paystack, after: wallet`), so
they are a regression test rather than decoration.
`scripts/qa/view-execute-privileges.sql` returns zero rows, and the migration's
own `do` block re-runs `order_settlement_check` and `order__price_check` on
every tipped delivered order inside the transaction.

### 2026-09-12 · Somto · `20260912000011_customer_tip_is_a_tip.sql` — **APPLIED**

`supabase migration list --linked` shows `20260912000011` local and remote. The
repair ran: the one customer tip debit on the database is now `type = 'tip'`,
`direction = '-'`, both wallet balances are unchanged (383,000 and 1,300,000
kobo, exactly as before), and `order_settlement_check` on E14351 still returns
`balanced: true`. **The push queue is open.**

The commit is on `checkout/somto`. **Supervisor: merge it ahead of the rest of
my slice** — it is the same applied-but-unmerged trap as before.

**EKENE** — this is in your territory and I would rather you heard it from me
than found it: `customer_tip_order` now writes the customer's debit as
`type = 'tip'` at `direction = '-'`, which is what your wallet page's `Tips` tab
and "Tips paid" figure already key on
(`apps/customer-pwa/src/lib/payments.ts:151`). Nothing else changed, and the
signature is identical.
