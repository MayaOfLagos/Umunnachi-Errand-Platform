# Money build — findings

**The platform owner asked for this file specifically.** Anything you discover that is not your job goes here: a bug in code you were not sent to fix, an improvement you made that nobody asked for, a product idea that occurred to you while reading, something in the contract that is wrong or dangerous, or something another agent is about to get wrong.

**Do not fix things outside your slice.** Write them down and keep moving. The one exception is a change so small and obviously correct that describing it takes longer than doing it — make it, and log it here anyway.

Format:

```
### [your-name] one-line title
What you saw, where (`file:line`), what you would do about it, and how confident you are.
```

---

### [supervisor] Customer checkout is a static mock and offers cash on delivery
`apps/customer-pwa/src/app/(customer)/checkout/page.tsx` runs on seeded arrays, has no order-creating RPC behind it, and offers "Cash on delivery". Wiring checkout is out of scope for this build. It must not ship enabled while `runner.cash_enabled` is false. Flagged so it is not forgotten.

### [supervisor] `pricing.rain_multiplier` has no weather source
There is no weather feed in the platform. Nkiru is adding `pricing.rain_active` as a manual admin toggle. If a feed is ever added, that toggle is the seam to replace.

### [Obiora] A custom errand's shopping budget is charged to the customer and credited to nobody
Six delivered custom errands, `orders.subtotal_kobo` = `custom_errand_details.budget_kobo`, and `custom_errand_details.reimbursement_kobo` is what the rider actually spent. E12519: budget ₦4,000, reimbursement ₦3,925, customer charged ₦5,600 in total. **Neither number moves.** The rider is out of pocket the ₦3,925 he spent on the goods, and the customer never gets the ₦75 change back. `20260909000002_runner_delivery.sql:28` flags this ("the seeded ledger has never credited it either, and inventing it now would put every historical errand out of balance") and nothing has been done about it since.

It is not my slice, and the runner build's reasoning for leaving it was right at the time. But it is now visible: `order_settlement_check` would fail on all six, so `settle__components` names the money as a sixth component, `goods_budget_kobo`, rather than pretending the errands balance. Grep `goods_budget` and you will find exactly which orders have unattributed money.

What I would do: credit the rider `reimbursement_kobo` as a `spend`-reversal / reimbursement wallet row and refund `budget - reimbursement` to the customer, both keyed off the order, and drop the `goods_budget` component. That is a slice of its own and it needs a product decision about who keeps the change. Confidence: high that the money is wrong; medium on the right fix.

### [Obiora] A refund takes money out of Errand's pocket and nothing records it
`admin_issue_refund` → `admin__refund_to_wallet` (`20260907000002_admin_rpcs.sql:54`) credits the customer's wallet and does nothing else. The vendor keeps their earning, the rider keeps the fee, and the platform's take is untouched — so a refund is paid entirely out of Errand's margin and appears nowhere. 42 completed refund rows exist in the seeded data today.

`ledger_source` already has a `refund` value waiting for exactly this. One line in `admin__refund_to_wallet` — `perform public.record_platform_ledger('refund', -_amount_kobo, _order_id, v_order.customer_id, v_order.vendor_id, _reason, 'platform:refund:' || v_tx.id::text)` — makes the platform's revenue number honest. I did not make it: `admin__refund_to_wallet` is not my function and changing it changes what every refund costs the business, which is a decision, not a patch. Confidence: high.

### [Obiora] `packages/ui` cannot lint, on main as well as in every worktree
`packages/ui/package.json` declares `"lint": "eslint src"` and has no eslint anywhere in its dependency tree, so `pnpm lint` at the repo root fails on `@errand/ui#lint` with `'eslint' is not recognized`. Reproduced on the untouched main checkout, so it predates this build — but it means "pnpm lint clean" is not something any agent in this build can honestly tick as written. Every other package lints clean (one pre-existing `_href` unused-var warning in `apps/runner-pwa/src/components/oso/hero-card.tsx`, also on main).

Fix is either adding eslint + a flat config to `packages/ui`, or dropping the script. One line either way; I left it alone because a shared package's tooling is not my slice and eight people are about to run `pnpm lint`. Confidence: certain.

### [Obiora] `pnpm db:types` output depends on which Supabase CLI answers
`pnpm db:types` resolves `supabase` from PATH (v2.116.0 here); `npx supabase` fetches v2.117.0. The two emit different schema sets — the committed `packages/db-types/src/database.ts` contained the `storage` schema and the regenerated one does not, which is 541 of the 935-line diff on a change that only added one column and a handful of objects. Nothing in `apps/` or `packages/` references `Database['storage']`, so it typechecks clean, but every agent who regenerates will churn those lines depending on which CLI they have.

Worth pinning `supabase` as a root devDependency so `pnpm db:types` is reproducible. Confidence: high.

### [Obiora] `admin_wallet_recon_run` writes one result row per wallet and I did not copy that for orders
`wallet_recon_results` stores all 65 wallets on every run. Delivered orders are unbounded — 208 today — so `settlement_recon_results` stores only the orders that FAILED. A clean run writes nothing there and the counter on `wallet_recon_runs.orders_unbalanced` is the record. Mentioning it because it is an asymmetry a reviewer will notice and assume is a bug. Deliberate.

### [Obiora] The `admin_settlement_recon` view calls a function per row
`settle__components` runs once per delivered order, and each call issues four aggregate queries. At 208 orders a full scan is fine; at 50,000 it will not be. It is only ever scanned whole by `admin_wallet_recon_run`, and every other use filters by `order_id`, so this is a "come back when the recon run gets slow" note, not a problem today. The fix when it arrives is a set-returning version that does the four aggregates as joins.

### [Obiora] A Postgres view does not launder function EXECUTE — worth knowing before you write one
Any view whose definition calls a function requires the *caller* to hold `execute` on that function, and this is true of a classic view as much as a `security_invoker` one. I tested both. So the usual pattern — lock a helper down to `service_role`, expose it through an `admin_*` view — silently does not work: revoke `execute` from `authenticated` and the admin loses the view too, with `permission denied for function`, not an empty result.

The shape that does work is an admin-gated wrapper the invoker may call, delegating to the locked-down function. `admin__settlement_components` is that wrapper. Uche and Kelechi will both hit this the moment they put a `security definer` helper behind a view; flagging it so they do not each spend an hour on it.

Related, and the reason it mattered here: `security definer` changes the database role, not `auth.uid()`. Inside `runner_confirm_delivery`, `auth.uid()` is still the **rider's**. Any authorisation check in a function that settlement calls has to allow the rider through, which is why `settle__components` has a party branch and the view has a wrapper rather than one guard doing both jobs. Confidence: certain, tested.
### [Nkiru] Every delivery fee prices a straight line the rider cannot ride
`quote_order_pricing` measures `ST_Distance(vendor.location, dropoff)` — crow-flies, as the
task specified. The seed already knew that is wrong: `scripts/seed-demo.mjs:~660` computes
`distanceM(pickupXY, dropXY) + between(100, 900)`, i.e. somebody added 100–900 m of jitter
precisely because the road is longer than the line. On my sample of seeded orders a re-quote
lands materially below the stored fee, and that gap is money the rider is not paid for petrol
they burn. Umunnachi is not a grid; a compound 800 m away across the stream can be a 2 km ride.
**What I would do:** either a `pricing.road_distance_factor` (default ~1.3, applied to the
PostGIS metres before the per-km line and reported in the breakdown), or a real routing
distance cached per vendor/village pair. A factor is an hour's work and is honest about being
an estimate; routing is right but needs a provider and a budget. Either way it belongs in the
engine, which is now the single place it can be fixed. High confidence this matters at launch.

### [Nkiru] My own task file contradicts itself on the worked example
`docs/money-build/04-TASKS/nkiru.md` shows a sample response with `delivery_fee_kobo: 96000`
and `total_kobo: 1223500`, while the acceptance criterion immediately below says
"delivery_fee_kobo is 96,450 kobo (₦964.50) before clamping". 60000 + 36450 = 96450, so the
sample JSON is the one that is wrong (it looks like the seed's round-to-the-nearest-₦100
cosmetic leaked into it). I built to the acceptance criterion: the engine returns 96450 and a
total of 1223950. Flagging so a reviewer checking against the sample JSON does not think the
engine is broken.

### [Nkiru] `pricing.runner_fee_pct_of_delivery` cannot exceed 100 until settlement can record a subsidy
The engine clamps the percentage to 0–100. Above 100 the runner is paid more than the customer
was charged for delivery — rain pay, a rider incentive — and `order_settlement_check` would
raise `settlement_imbalance` unless settlement also writes a **negative** `platform_ledger` row
with `source = 'runner_incentive'` (`02-CONTRACT.md` §4.4 already allows for exactly this).
**Obiora / Chidi:** if you add that row, tell me and I will lift the clamp. Until then the lever
is deliberately one-directional: promotions down, subsidies no.

### [Nkiru] `settle__resolve_runner_fee` must read the stored column, not recompute the percentage
**Obiora.** `orders.runner_fee_kobo` is the number the quote produced at order time. If seam 1
recomputes `delivery_fee_kobo × pricing.runner_fee_pct_of_delivery / 100` at settlement instead,
then changing that setting silently reprices every order already in flight, and a rider is paid
something different from the figure shown on the trip card before they accepted (pre-mortem 5.6).
Read the column. `public.pricing__runner_fee_kobo(bigint)` exists in `20260911000002` for the
*quote* path only — it is deliberately not what settlement should call.

### [Nkiru] `quote_order_pricing` cannot price a custom errand, and the frozen signature cannot either
`orders.type = 'custom_errand'` has no `vendor_id`, so there is no pickup point, and the contract's
signature takes a vendor rather than a pickup geography. The function raises `vendor_required`
rather than guessing. Custom errands are therefore still priced by the flat
`pricing.custom_errand_service_fee_kobo` with no distance component at all — a 300 m errand and an
8 km errand cost the customer the same and pay the rider the same. **What I would do:** add
`quote_errand_pricing(_pickup geography, _dropoff geography, _budget_kobo bigint, …)` sharing the
same `pricing__*` helpers. That is a new signature, so it is a `07-REQUESTS.md` item for whoever
owns Zipu m, not something I should invent inside this build.

### [Nkiru] Three settings describe the night window and two of them disagree
`pricing.night_multiplier`'s description says "22:00–06:00 uplift"; `hours.night_surge_start` /
`hours.night_surge_end` say 22:00 / 06:00; and `hours.platform_close` is `"23:00"` with the
description "Above this, night surge kicks in". An operator moving the night window has three
plausible places to do it and only one of them (`hours.night_surge_*`) is what the engine reads.
**What I would do:** rewrite `hours.platform_close`'s description to stop mentioning surge, which
is a one-line change in someone else's settings block, and add an `InfoHint` on the Pricing tab
pointing at the Hours tab. Low risk, and it stops a confident operator getting it wrong.

### [Nkiru] `features.rain_multiplier_active` is now a dead switch and should be deleted
It described itself as the manual weather trigger, drove nothing, and is superseded by
`pricing.rain_active`. I did not delete it — it is a live `admin_settings` row that also has a
`feature_flags` mirror and a `key-meta.ts` entry, and deleting rows other people's pages read is
not my slice. What I did do (small, and describing it takes longer than doing it): rewrote its
`description` and its settings-page label/consequence to say "superseded", so nobody flips it
expecting a price to move. **Uche:** deleting the key and its `feature_flags` row belongs with the
admin surface work.

### [Nkiru] The seed's prices had quietly drifted from `admin_settings`
`scripts/seed-demo.mjs` hard-coded `60000 + round(km × 15000)`, clamps of `60000`/`350000`, and a
service fee of `subtotal × 0.025` capped at `30000` — four numbers that are also settings, and that
would have gone on disagreeing the moment anybody edited one. I changed the seed to read the
settings (in my slice: the seeded data has to be consistent with the engine). I left the
round-to-the-nearest-₦100 as a demo cosmetic, documented in a comment, because seeded prices that
read like a price list make better screenshots than ₦964.50.

### [Nkiru] Two sources of truth for the minimum basket, and nothing said which wins
`vendors.min_order_kobo` (a per-vendor column, default ₦1,000) and `pricing.min_order_kobo` (a
per-category setting, `{"food":100000,"groceries":200000,"pharmacy":100000}`) both exist and no
function had ever read either together. The quote returns the **stricter** of the two, so a vendor
cannot undercut a platform floor, and reports which one applied in `breakdown.min_order_source`.
That is a product decision I had to make to ship the function; if the product owner wants the
vendor's own figure to win, it is one `greatest` → `coalesce` away.

### [Nkiru] `settle__resolve_runner_fee` treats a deliberate zero as "not set"
Read out of the live database after `20260911000001` landed:

```sql
select case when coalesce(o.runner_fee_kobo, 0) > 0 then o.runner_fee_kobo
            else coalesce(o.delivery_fee_kobo, 0) end
```

The `> 0` fallback is right for the backfill window — an order written before the column existed
has a zero that means "nobody set this". But once `quote_order_pricing` is writing the column,
zero is a value: `pricing.runner_fee_pct_of_delivery = 0` is a legitimate (if extreme) promotion,
and a delivery fee clamped to a multiplier of 0 produces one too. In that case the seam pays the
runner the **whole delivery fee** instead of nothing, which is the opposite of what was quoted.
**What I would do:** make the column nullable, or add a `runner_fee_set` marker, or — cheapest —
switch the guard to `o.runner_fee_kobo is not null` once every order is written by the engine.
Obiora's function, Obiora's call; raised in `07-REQUESTS.md` too. Low severity today because
nothing writes a zero, and it stops being theoretical the day checkout is wired.

### [Nkiru] The crow-flies gap, measured
Now that the engine is live, `pnpm pricing:verify` puts a number on the finding above: across a
twelve-order sample of seeded deliveries the re-quote comes out **₦76.48 lower on average**, on
fees between ₦647 and ₦1,050 — roughly 9%, and worst at ₦147 on a 1,833 m order the engine
measures as 1,020 m. That is the rider's petrol.

### [Nkiru] `packages/ui` has a `lint` script and no eslint to run it
`pnpm lint` fails on `@errand/ui` with `'eslint' is not recognized as an internal or external
command` — the package declares `"lint": "eslint src"` and has no eslint dependency installed.
Identical on `main`, so it predates the money build, but it means one package in the monorepo has
never actually been linted and `pnpm lint` has a guaranteed non-zero exit for everyone. Either add
the dependency or drop the script.

### [Chidi] `tx_type.commission` and its wallet icon are now permanently dead, and should be removed
`01-DESIGN.md` §1 flagged that the `commission` value in `tx_type` "exists, has an icon in the
runner wallet UI, and no migration ever inserts one". After this slice it is not merely unused —
it is **unreachable by design**. Contract §3.1 step 6 is explicit: credit the rider the net and
record the commission in `platform_ledger`, "never a debit against a wallet that never held the
gross". So nothing will ever write a `commission` wallet row, and
`apps/runner-pwa/src/components/oso/list-card.tsx:172` has a `case 'commission':` that can never
be reached.

Counted on the live database today: 426 `earning`, 189 `spend`, 149 `fund`, 46 `tip`, 43
`refund`, 29 `payout`, 24 `referral_credit`, 2 `adjustment`, **0 `commission`**.

**What I would do:** delete the `case` from `list-card.tsx` and leave the enum value alone. A
`tx_type` value cannot be dropped from Postgres without recreating the type, which is not worth
it on a live money column — but an icon branch in the rider's wallet for a row that can never
exist is a small lie in the UI, and the next person to read it will assume a commission debit is
coming and design around one. Kelechi's slice touches that file. Confidence: certain on the
facts, high that removing the branch is right.

### [Chidi] `runner_order_brief.earnings_kobo` is the gross, and three surfaces show it as take-home
`runner_order_brief` (`20260909000001:~370`) returns `earnings_kobo = delivery_fee_kobo +
tip_kobo`. That was exactly right when a rider took 100% of the fee. It is now the number a rider
sees before accepting minus nothing, followed twenty minutes later by a wallet credit of the net
— which is the arithmetic-discovery problem pre-mortem 5.6 exists to prevent, arriving through
the back door.

I added `payout_kobo` (net fee + the whole tip) alongside it on both rider views rather than
redefining `earnings_kobo`, because quietly changing what an existing column means is how two
surfaces end up showing different money, and because `runner_order_brief` is a `returns table`
function — changing its shape needs a drop-and-recreate that takes both views down with it.
Flagged to Kelechi in `07-REQUESTS.md`.

**What I would do:** once Kelechi has switched the cards to `payout_kobo`, drop and recreate
`runner_order_brief` with `earnings_kobo` meaning the net, so there is no gross number left on a
rider surface at all. That is one migration and it needs the two views recreated in the same
file. Confidence: high that it matters, medium on the timing — it is safer after the UI has moved.

### [Chidi] `runners_self_update` is a policy with no WITH CHECK, kept harmless only by a missing grant
`20260905000006_runners.sql:83` is `create policy runners_self_update on public.runners for update
using (user_id = auth.uid())` — no `with check`. Read on its own it says a rider may update their
own row, and `runners` holds `verified_at`, `rating_avg`, `ratings_count`, `trips_count`,
`suspended_at`, and now six `commission_*` columns. A rider who could write that row could verify
themselves, set their own rating and zero their own commission.

It is inert today, and only by accident of privilege rather than by the policy: `authenticated`
has **no** UPDATE grant on `public.runners` (I checked `has_table_privilege` against the linked
project — false). Every write goes through a `security definer` RPC. So nothing is exploitable
right now.

But the policy reads as a live permission and it is one `grant update on public.runners to
authenticated` away from being one — and that grant is a plausible thing for someone to add while
wiring a profile form. I revoked UPDATE on my six columns specifically, so the money columns stay
safe even if that happens. **What I would do with the rest:** either drop the policy (nothing
uses it) or give it a `with check` that pins it to the columns a rider may legitimately own. Not
my slice, and dropping a policy other people's code might depend on is not a change to make
quietly. Confidence: certain on the facts, high that the policy should go.

### [Chidi] With commission live, a cash order makes the rider owe Errand its commission in banknotes
**Emeka — this is a consequence of my slice landing before yours, not a complaint about the
design.** Under contract §3.1b the rider physically holds `total_kobo` and their debt nets to
`vendor_net + platform_take`. As of `20260911000003`, `platform_take` includes the runner
commission, because the rider collected the whole delivery fee in cash and Errand's share of it
has to come back somehow.

That is correct and it is the only arithmetic that balances. Three things worth having in front
of you before you write `settle__runner_debt`:

1. **The rider's debt is now larger than it would have been yesterday**, by exactly the
   commission, on every cash order. `runner.max_debt_kobo` ships at ₦5,000 — roughly six or seven
   average orders of vendor share before a rider is blocked from going online, and commission
   brings that ceiling closer.
2. **`runner_net` in §3.1b is net of commission.** If you compute the earnings auto-apply from
   `orders.runner_fee_kobo` rather than from what settlement actually credited, you will apply
   too much and the check will fail by exactly the commission.
3. **Nothing about the disclosure changes.** `runner_trip_earnings` shows fee, commission and
   payout, and under cash "payout" is money the rider already has in their pocket rather than
   money arriving in the wallet. The offer card will need a different sentence for a cash order,
   and that is Kelechi's, but the numbers underneath it are the same numbers.

The standing recommendation in pre-mortem 5.5 — do not enable cash at launch — gets stronger
with commission live, not weaker. Confidence: high.

### [Chidi] A rain-pay subsidy pays the rider more and takes a tenth of it straight back
`pricing.runner_fee_pct_of_delivery` above 100 is a platform subsidy (Nkiru's note above, and
Obiora's `runner_incentive` row makes it balance). But commission is charged on
`runner_fee_kobo`, so raising the rider's fee also raises the commission taken from it: Errand
tops a rider up by ₦200 for riding in the rain and immediately keeps ₦20 of it.

Arguably correct — the rider is paid more and keeps 90% of the extra — and arguably absurd, if
the subsidy was meant to be a gift. It is a product decision nobody has made, and it will be made
by default the first time someone sets that setting above 100.

**What I would do:** when the clamp is lifted, charge commission on
`least(runner_fee_kobo, delivery_fee_kobo)` so a subsidy is never taxed, and say so in the
setting's description. That is a one-line change in `settle__runner_commission`, and I have not
made it because nothing can set the percentage above 100 today and inventing the policy
unilaterally is worse than naming it here. Confidence: high that it will surprise someone;
medium on which answer the product owner wants.

### [Chidi] The cap makes a long trip nearly free for Errand, which is the point, and nobody can see it yet
Pre-mortem 5.2 predicted this and asked for the mitigation. With the shipped defaults Errand
earns **10% on a ₦600 run and 2.2% on a ₦9,000 one** — the ₦200 cap binds above a ₦2,000 fee, and
above that every extra kilometre is free. That is deliberate and I would not change it: long
trips are the hardest to fill, ₦200 is the number riders repeat to each other, and a rider who
believes the cap is what makes the app worth using is worth more than the margin.

But the mitigation has not been built. **Uche:** the revenue page needs commission broken down by
trip distance band, or the cap stops being a decision and becomes an accident — the first time
average trip distance rises, commission revenue per trip falls and nothing on any screen explains
why. The join is `platform_ledger.related_order_id` to `orders.distance_meters` filtered to
`source = 'runner_commission'`. Raised in `07-REQUESTS.md`; Obiora flagged the same gap from the
ledger side. Confidence: certain.

### [Chidi] An improvement nobody asked for: the commission line is on the active-delivery view too
The task asked for the disclosure on the offer card, before acceptance. I put the same ten columns
on `runner_active_delivery` as well.

The reason: pre-mortem 5.6 is about a rider discovering a deduction by arithmetic, and a card that
says ₦900 for the whole ride to the customer, followed by a wallet row reading "Delivery fee ₦900
less Errand commission ₦90", is that discovery happening twenty minutes later than the card the
task worried about. It is the same three columns of SQL and the same function call, and a rider
who sees the same number before accepting, during the ride and in the wallet has been told the
truth three times rather than once.

It costs one extra `runner_trip_earnings` call per row on a view that returns at most one row per
rider. Logged here rather than folded in silently, per the guidelines.

### [Chidi] A product idea: the cap is the marketing, and nothing in the app says it out loud
The single most repeatable sentence in this whole build is *"Errand never takes more than ₦200
from one trip."* It is concrete, it is checkable, it is the thing a rider tells another rider at
the Nkwo park, and it is the answer to the objection every commission scheme gets ("so the harder
I work the more you take"). Right now it exists only as `pricing.runner_commission_max_kobo` in an
admin table.

**What I would do:** put it on the rider's wallet screen next to the tips line that already says
100% of every tip is theirs, and — better — surface it the moment it actually bites, on the trip
where the cap saved them money: *"Errand's share was capped at ₦200 — the cap saved you ₦700 on
this one."* `commission_capped` and `uncapped_kobo` are already in `runner_trip_earnings` for
exactly that sentence. It is Kelechi's screen, so it is a suggestion and not a commit.
Confidence: high that it converts better than any badge; it is the runner equivalent of the
break-even line in `01-DESIGN.md` §4.3.
### [Emeka] `on conflict (idempotency_key) do nothing` on a wallet write silently corrupts the balance
`apply_wallet_transaction` (`20260907000001_admin_views_batch1.sql:237`) is a **before** insert trigger, and it
updates `wallets.balance_kobo` itself. With `on conflict do nothing`, Postgres fires the before-trigger, the
trigger moves the balance, and *then* the row is discarded as a duplicate — so the money moves and there is no
row to show for it. Reconciliation would report drift on a wallet whose ledger looks perfect.

Nothing in the codebase does this today: Obiora's settlement uses plain inserts with unique keys, so a replay
aborts the transaction instead (`00-BRIEF`'s "idempotency, twice over"). But it is the obvious thing to reach for
the first time somebody makes a money write idempotent, and it looks *more* careful than the plain insert.
**Amaka and Kelechi are both about to write wallet rows** — a subscription charge and an instant-payout fee.
What to do instead: pre-check the key inside the transaction and skip the insert entirely (`debt__write` and
seam 5 in `20260911000005` both do this), or keep the plain insert and let a duplicate abort. Confidence: certain,
reproduced.

### [Emeka] A rider can withdraw their whole wallet while owing Errand cash
`runner_request_payout` (`20260909000003_runner_money.sql:541`) checks the balance and nothing else. A rider who
has collected ₦11,275 of Errand's money at the door can, the same minute, withdraw every kobo in their wallet to
their bank and stop answering the phone. The debt ceiling I built stops them going *online* and stops them taking
another cash order; it does not stop them taking the money out.

That is deliberate on my side — payouts are a basic, not a lever (`01-DESIGN.md` §4.3 "never gate the basics"),
and a rider who cannot withdraw their legitimate earnings because of a debt Errand asked them to carry is a rider
who leaves. But "deliberate" is not the same as "safe", and the honest options are worth a product decision:
cap a payout at `balance − debt` while debt is outstanding (my preference: it takes nothing they have earned, it
only stops them withdrawing money that is not theirs); or leave payouts alone and accept the exposure, bounded by
`runner.max_debt_kobo`, which is what ships today. It is one condition in `runner_request_payout` either way.
I did not make it: that function is not my slice and the answer is a policy choice, not a patch. Confidence:
certain that the hole exists; medium on which way to close it.

### [Emeka] A refund on a cash order would pay the customer twice over
`admin__refund_to_wallet` credits the customer's **wallet**. On a cash order the customer never paid into a
wallet — they handed notes to a rider — so a refund would put money into an account they may never use, while
the rider still owes Errand the full collection and the vendor has already been credited. Errand pays for the
refund twice: once out of the rider's debt it is trying to collect, once into a wallet balance it now owes.

This is the cash-shaped version of Obiora's refund finding above, and it has the same fix shape: a refund needs to
know `orders.payment_method` (which now exists) and, for a cash order, reduce the rider's debt rather than credit
a wallet — or pay out to a bank account. Not urgent, because `runner.cash_enabled` is false and no cash order can
exist. It must be closed before it is ever turned on, and it belongs with whoever owns refunds. Confidence: high.

### [Emeka] The checkout mock, and what has to be true before it is wired
The supervisor's note above stands: `apps/customer-pwa/src/app/(customer)/checkout/page.tsx:46` offers
"Cash on delivery — Pay runner in cash" on seeded arrays with no order-creating RPC behind it. **It remains
unwired and must not ship enabled.** I deliberately did not touch it — rewiring checkout is its own slice and
editing it now would conflict with nobody.

What changed underneath it: writing `payment_method = 'cash'` is now refused by a trigger on `orders` while
`runner.cash_enabled` is false, from every path including the service role. So the day checkout is wired, a cash
order fails **loudly** (`cash_disabled`, with a hint naming the setting) instead of quietly settling as a wallet
order and paying everybody twice. Wiring it properly needs four things beyond the switch: the customer's chosen
method carried into the order row, the rider's `cash_eligible` and debt checked *before* the order is offered
(`runner__can_take_order` does this in dispatch, but checkout should not offer cash at all when no eligible rider
is nearby), the refund path above, and a `payment_intents` row with `provider = 'cash'` — the enum value now
exists and nothing writes it — so cash collections appear in payment reporting rather than only in the debt
ledger.

### [Emeka] Cash on a Zipu m errand is arithmetically safe but the underlying reimbursement bug is not
Seam 5 derives the cash claim from what settlement says is owed rather than reading `orders.total_kobo` literally,
so on a custom errand the customer's shopping budget is excluded and the rider is never billed for groceries they
bought on the customer's behalf (06-LOG). `order_settlement_check` balances either way — I ran it.

What is *not* fixed, and is not mine, is the finding Obiora records above: `custom_errand_details.reimbursement_kobo`
is never credited to anybody, so the rider is out of pocket for the goods whether the customer paid by card or in
cash. Cash does not make that worse (the rider is at least holding the customer's money), which is why I left it
alone rather than blocking cash errands. But if cash is ever enabled *before* reimbursement is fixed, a rider doing
a ₦4,000 shopping errand is fronting ₦4,000 and settling against a debt ledger that has never heard of it.
Sequence the two: reimbursement first, then cash. Confidence: high.

### [Emeka] `runner_wallet_summary` counts an earning that went straight to debt as earnings
The view sums `direction = '+'` rows only (`20260909000003_runner_money.sql:193`), so a rider whose ₦769 fee was
applied against what they owe still sees ₦769 in "earned today" while their balance did not move. I think that is
the right answer — they *did* earn it, and hiding it would make the auto-apply feel like a deduction — but it
means the Wallet screen can show earnings that the balance does not reflect, and nobody has written the sentence
that explains why. **Kelechi:** `runner_debt_summary.applied_kobo` is that sentence's number, and
`runner_wallet_ledger` now labels the paired row "Applied to what you owe". A line under the earnings figure —
"₦769 of this went to what you owe" — costs nothing and pre-empts the support call. Not a bug; a gap between two
true numbers.

### [Emeka] `debt_blocked_at` answers "since when", and nothing reads it yet
The balance trigger sets `runners.debt_blocked_at` the moment a rider crosses `runner.max_debt_kobo` and clears it
when they fall back under, so "blocked since Tuesday" is answerable without scanning the ledger. I exposed it on
`runner_debt_summary` and `admin_runner_debt` and use it nowhere else. **Uche:** a rider blocked for eleven days is
a rider who is not coming back, and that is the column that finds them — it is the one number in this slice that
predicts an uncollectable debt before it becomes one.


### [Ngozi] `dispatch__plan_boost` had a migration-order trap that would have killed the plan boost silently
Contract §3 gives seam 6 to me as a stub and to Amaka as the implementation, exactly like seams 2, 3 and 5. Those three work because Obiora's stub is `20260911000001` and the implementations are `000003` and `000005` — the stub is always replaced by a *higher* number. Seam 6 is the other way round: **Amaka is `000004` and I am `000006`.** A plain `create or replace function public.dispatch__plan_boost` in my file would therefore overwrite her working implementation with `select 0` every time the stack is replayed from scratch, and dispatch boost would be dead with nothing in the logs to say so. It would survive her `db push` (hers ran first, then mine replaced it), so the bug would only appear on a rebuild — a fresh environment, a restore, a `db reset` — and the symptom would be "paying riders stopped getting the tie-break" months later.

Fixed in my own file: the stub is created only when `to_regprocedure('public.dispatch__plan_boost(uuid)')` is null. Amaka's implementation is never touched, whichever order the files run in. **Amaka: you do not need to do anything, but do not change your `create or replace` to a bare `create`, and do not assume the stub will be there to replace.** Confidence: certain — it is just migration ordering.

### [Ngozi] Queue age is shift start, not time since the last job, and the physical queue at a motor park is the second one — ADOPTED, contract §5 corrected
Contract §5 defines `queue_secs := extract(epoch from now() - runner_status.online_since)` and I have implemented exactly that. But `online_since` is stamped when a rider goes online and is **not** reset when they finish a delivery (`runner_confirm_delivery` puts them back to `online` and leaves the column alone — `20260909000002_runner_delivery.sql:389`). So a rider who came on at 6am and has since done eight trips still outranks a rider who came on at 11am and has done none, for the whole of the day, at every tie.

Every rider at Nkwo park already understands the opposite rule: you finish a run, you go to the back of the queue. Shift start rewards being early once; time-since-last-job rewards being available now, which is the thing dispatch actually wants to buy. It also quietly compounds — the rider who wins a tie at 9am is more likely to win the next one, because their `online_since` keeps getting older while everyone else's does too.

What I would do: add `runner_status.available_since`, set to `now()` on going online **and** whenever a rider returns to `online` from `on_delivery`, and rank on that. `online_since` keeps its current meaning and keeps feeding the "Online since 6:20am" line on Today and in the admin fleet table, which would read wrong if it were reset. That is two columns doing two different jobs rather than one doing both badly.

I have not done it, because contract §5 names `online_since` and I am not changing a ranking input unilaterally on the day three other slices are being written against it. **Supervisor: this is a one-line contract change and a ten-line migration, and it is worth making before riders learn the current rule.** Confidence: high on the diagnosis, high on the fix.

**Adopted.** §5 now defines `idle_since := greatest(runner_status.online_since, last job completed_at)` and `20260911000006` implements it. Computed in SQL rather than maintained as a column, so there is no call site to forget: a lateral bounded by `placed_at > online_since - 1 day`, 3 µs per rider however long their history. It also catches the rider who handed a job back to support, whom `runner_report_problem` leaves with no timestamp of its own — `coalesce(delivered_at, cancelled_at, case when status = 'disputed' then updated_at end)`. Assertions 17 and 18; 18 is the half nobody asked for, checking the longest shift still wins when nobody has had a job, so the correction does not just move the unfairness somewhere else.

### [Ngozi] The distance bands stop at 3 km, so every rider between 3 km and 8 km is ranked as equidistant — ADOPTED, contract §5 corrected
Design §4.1 says the bands are "0–500 m, 500 m–1.5 km, 1.5–3 km, **then the expansion rings**". Contract §5 froze `width_bucket(distance_meters, array[500, 1500, 3000])`, which has no expansion rings: `width_bucket` returns 3 for anything at or beyond 3 km, so a rider 3.1 km away and one 7.9 km away land in the same band and distance stops separating them entirely. Inside that band the order is grade, then plan, then queue age.

That matters because the dispatch-order Edge Function widens the search to 5 km and then 8 km (`dispatch.radius_expansion_km = [3, 5, 8]`), and the third attempt is exactly the case where the pool is thin and delivery time is already bad. A gold rider 7.9 km away currently beats a bronze rider 3.1 km away — which is the one place ADR-004's "nothing crosses a band" protection is not doing anything, because the band is five kilometres wide.

`array[500, 1500, 3000, 5000]` matches the design prose and costs nothing: it is one literal, and `band * 1000` keeps working. I implemented the contract as written and did not change it. Confidence: high.

**Adopted**, and the supervisor went one better: `array[500, 1500, 3000, 5000, 8000]`, so the outermost ring matches the last dispatch attempt rather than trailing off after it. Assertion 19 puts a gold rider on a plan at 7.9 km against a bronze rider at 3.1 km and checks the bronze rider wins by 978 points.

### [Ngozi] "Fewer than 20 trips ranks as silver" can be parked on, and I read it the narrower way
Contract §5's new-rider grace is `first_online_at > now() - 30 days` **or** fewer than 20 trips. Read with trips counted inside the score window, a rider could hold a silver dispatch floor indefinitely by staying under 19 trips a month, and a genuinely bad rider with 400 lifetime trips would get the floor back the moment they had a quiet month.

I read the trip half as the **lifetime** count instead: grace is for riders who have not yet had a fair chance, and a rider with 400 trips behind them has had theirs. The grade floors themselves (design §4.2) still count trips in the window, which is what makes the score and the grade agree about the same 30 days. The narrow reading closes most of the hole — you can only park on grace by never having worked — and it is the reading pre-mortem 5.3 describes ("a new rider is Bronze, so loses every tie-break, so cannot reach the 20-trip floor"). Both readings are consistent with the words in §5; I documented the choice in `runner__grade_floor`'s comment so the next person does not have to guess. Confidence: high that this is the intent; flagging it because it is a judgement call, not a reading.

### [Ngozi] Five seconds is measured from `offered_at`, and the rider does not see the offer at `offered_at`
Design §5.4 gives a rider five seconds to decline with a reason before it stops costing them acceptance rate. `runner_respond_to_offer` measures that from `runner_offers.offered_at` — the moment the row was inserted — because that is the only timestamp the server has. Between that insert and the rider's thumb there is a Postgres CDC broadcast, a websocket hop over a Nigerian mobile network, a React render and a human reading a route and a fee. On a good connection that is under a second. On a bad one it is most of the five.

So the rule is really "decide in five seconds minus your network", and the riders it will be hardest on are the ones with the worst phones. The fix is a client-supplied `shown_at` — but a client-supplied timestamp that improves your own score is not something to accept without thought, so it wants a server-side sanity bound (clamp to `offered_at + ttl`) rather than a simple trust. Not built. In the meantime the decline drawer is deliberately two taps with no confirm step, which is what makes five seconds reachable at all. Confidence: high that the effect is real; unmeasured in production because there is no production.

### [Ngozi] `admin_force_runner_offline` never cleared `online_since` — harmless yesterday, a queue-jump today
`20260907000002_admin_rpcs.sql:953` sets `status = 'offline'` and leaves `online_since` alone. The column was added two days later (`20260909000001`), so the function simply never learned about it; until now the only symptom was the admin fleet table saying a rider had been "online since 6am" while they were offline.

It stops being cosmetic in this migration, because `online_since` is now the dispatch queue tie-break. A rider forced offline and back on would keep a several-hour head start at every hotspot they stood in. Fixed in `20260911000006` with a `create or replace` — same body otherwise. It is the smallest possible change and describing it took longer than making it, which is the exception the guidelines allow, but it is logged here because it is somebody else's function.

### [Ngozi] The demo database was ten bronze riders, and that is what the ranking looked like it was worth
Before the seed rework, `runner_score_recompute_all()` against the existing demo data gave: ten riders, every one computed **bronze**, every one lifted to **silver by new-rider grace** (all ten had under 20 trips inside the 30-day window), scores clustered between 55 and 68. Dispatch at a hotspot would have tied all ten and fallen through to queue age every time — which is a truthful result for that data and a completely useless demonstration of a ranking whose entire job is telling riders apart.

The cause was volume, not the formula: ~250 orders over 45 days across ten riders is ~12 delivered trips each inside the window, and the grade floors ask for 20 and 50. The seed now deals trips by deficit rather than at random and runs roughly double the order volume inside the window. Worth knowing generally: **any grade scheme with trip floors is invisible until the demo data has the trips to clear them**, and it is the kind of thing that reads as "the feature does not work" in a walkthrough.

### [Ngozi] Nothing stops a rider holding two live offers for two different orders at once — ADOPTED, contract §5 corrected
`find_dispatch_candidates` excludes riders who are on a job (`orders.status in ('runner_accepted','picked_up','en_route')`) and riders who already refused *this* order. It does not exclude a rider who is, right now, sitting on a pending offer for a different order. Two orders going out within the same 15-second TTL — routine at a lunchtime hotspot — can be offered to the same rider, and whichever they accept leaves the other to expire against them.

Under the old ranking that was a lottery. Under the new one it is systematic: the highest-graded rider in a band is now deterministically first for *every* order dispatched from that pickup point in that window, so the best riders collect the most simultaneous offers and the most expiries — and expiries are the thing acceptance rate punishes hardest. The ranking makes an existing race condition worse in a way that specifically penalises the riders it is meant to reward.

The fix is one more CTE in `find_dispatch_candidates` — exclude `runner_offers where status = 'pending' and expires_at > now()` — and I did not make it, because it changes which riders dispatch considers, the Edge Function is not being redeployed in this build, and a rider excluded from a dispatch attempt that then fails is a different kind of bad. It wants measuring against `dispatch_events` first. **Uche/supervisor: worth a look before launch.** Confidence: certain that it can happen; medium on whether the exclusion is the right fix.

**Adopted**, and the `holding` CTE is in `20260911000006`. The worry above — a rider excluded from an attempt that then fails — is bounded by `expires_at > now()`, so the exclusion is at most one offer TTL long and lifts on its own. Assertion 20 checks the closest, best, paying rider is skipped while they are holding one; **21 checks the exclusion lifts the second it expires**, which is the failure mode that would otherwise have been introduced by the fix: a rider nobody ever answers for, quietly removed from dispatch for good.

### [Ngozi] `runners.trips_count` is a lifetime counter that only ever goes up, including for orders that were later disputed
`runner_confirm_delivery` increments `runners.trips_count`, and nothing decrements it — an order that is delivered and then disputed, refunded or reversed keeps its trip. I use the window count from `orders` for everything the score does, so this does not affect grades, but `trips_count` is what the runner profile and the admin fleet table show a human, and it is what my new-rider grace tests against. It is close enough for grace (a rider with 19 disputed deliveries is not the case grace exists for), and wrong enough on a profile screen to be worth saying out loud. Confidence: high, low impact.

### [Ngozi] An unasked-for tool: `scripts/qa/migration-dry-run.mjs`, so you can test a migration you are not allowed to push yet
Five of the eight agents on this build spend most of it unable to apply the thing they are writing, because migrations go in numeric order against one shared hosted project and there is no local stack. The options were a `db push` out of order, or reading the SQL carefully and hoping.

There is a third. `supabase db query --linked` sends a whole file as one implicit transaction, so `begin; <the migration>; <your assertions>; rollback;` runs every statement — `create type`, `alter table`, a trigger firing, an `explain analyze` on a hundred thousand rows you inserted two statements earlier — against the real Postgres, the real schema and the real seeded data, and leaves nothing behind. I verified that by creating a table inside one and checking `pg_class` afterwards: gone. My whole slice was built this way before the queue reached `000002`.

```bash
node scripts/qa/migration-dry-run.mjs supabase/migrations/20260911000004_runner_plans.sql
node scripts/qa/migration-dry-run.mjs <yours> <your-assertions.sql>
```

**Two things it cannot do, and both have bitten this build already.** It connects as a superuser, so every `revoke` is invisible to it — a slice that passes here can still return "permission denied" to `service_role` or hand data to `authenticated`. Probe those inside your assertions with `set local role service_role` / `set local role authenticated`; `scripts/qa/dispatch-adr004.sql` §14 is a worked example, and it is how I caught myself making `find_dispatch_candidates` `security definer`. And it will not catch `alter type … add value`, which Postgres refuses inside a transaction — Emeka's `payment_provider` addition has to be tested some other way.

Built it because I needed it, kept it because the four agents behind me need it more. Confidence: certain; it is how every number in `reports/ngozi.md` was produced.

### [Ngozi] `spawnSync` on an `.cmd` fails with EINVAL on Node 20+, which is every script in `scripts/qa/` that shells out
Node 20.12 and later refuse to `spawnSync('npx.cmd', …)` without `shell: true` — a Windows security fix for CVE-2024-27980. Both of my scripts hit it, and the pattern `process.platform === 'win32' ? 'npx.cmd' : 'npx'` reads like it handles Windows while being exactly the thing that breaks on it. Fixed in mine with `shell: true` and a `JSON.stringify`'d path argument. Nothing else in `scripts/qa/` shells out today, but the next one will, and this is a whole development environment where it silently does not work. Confidence: certain, reproduced.

### [Amaka] The admin plan dialog would have stripped a runner plan's features on save — fixed, because it is mine
`apps/admin-web/src/app/(admin)/plans/_components/plan-dialog.tsx:219` renders
`FeatureChecklist`, and `apps/admin-web/src/components/vendor-admin/_lib/labels.ts:9`
hardcodes `FEATURE_KEYS` as the eleven vendor keys. The form submits whatever is
ticked. The moment `/plans` lists runner plans — which it does from
`20260911000004` — an admin opening `runner_pro` and pressing Save would have
written back a features array with `trips`, `instant_payout` and `surge_access`
missing, because there were no checkboxes for them to be ticked in.

No database constraint catches this: the array is legal, it is just wrong. Fixed
rather than logged, because the page only lists runner plans because of my
migration. The checklist is audience-scoped, `audience` round-trips through the
form so an edit cannot move a plan to the other side, and the never-gated keys
render as "always on" rather than as a choice. The rest of the /plans audience
work — a selector for creating a runner plan, editors for the four new
columns — is Uche's and is written up in `07-REQUESTS.md`. Confidence: certain,
reproduced by reading the form's submit path.

### [Amaka] The vendor `free` plan has the same "a free plan lapses" bug I fixed for runners
`billing_apply_payment` gives every subscription a one-month period whatever it
costs, and `billing_expire_due`'s vendor loop takes an `active` row past its
period end to `past_due` and then `expired`. A vendor on the ₦0 `free` plan
therefore lapses monthly — a "Payment due" notification and then "Subscription
expired", for a plan they were never billed for, followed by their gated features
locking.

Nobody is on `free` in the seeded data, which is why it has never been seen. I
fixed it on the runner side (a zero-price plan short-circuits to `active`, and the
expiry job rolls its period forward instead), and deliberately did **not** fix the
vendor side: `00-BRIEF.md` says this build is not a change to vendor billing
behaviour, and the two loops are now visibly different, which a reviewer will
notice. The fix is the same three lines. Confidence: high — the code path is plain
to read, and the only reason it has not bitten is that the demo data avoids it.

### [Amaka] `subscription_payments.subscription_id` still points only at vendor subscriptions
Rather than repoint an existing foreign key on a live money table, I left
`subscription_id -> vendor_subscriptions(id)` alone and added
`runner_subscription_id -> runner_subscriptions(id)` beside it, with a check
constraint that exactly one of `vendor_id` / `runner_id` is set. It works and it is
safe, but it means a payments query has to coalesce two columns to find "the
subscription this paid for", and a third audience would add a third pair.

The tidier shape is one polymorphic `party_id` plus an `audience` column, or a
`subscriptions` table both audiences share. Either is a migration on a table that
already holds 21 paid rows, which is not something to do in passing during a money
build. Worth doing before a third audience exists — there is no third audience
planned, so this is a note rather than a recommendation. Confidence: high that it
is the right shape, low that it is worth the risk today.

### [Amaka] `billing.runner_default_mode` is a two-value setting with a free-text editor
`apps/admin-web/src/components/settings/key-meta.ts` has no choice-list value
kind, so `billing.runner_default_mode` — which accepts exactly `platform_pct` or
`subscription` — renders as a text box. (Its *tab* is settled: the three
`billing.runner_*` keys sit in Emeka's new `runner` group, "Runner & cash",
rather than inventing a `billing` one — answered in `07-REQUESTS.md`.) I named both values in the `consequence`
sentence and said what an unrecognised one does, rather than inventing a new
input kind for one setting. The same gap will bite the next enum-shaped setting
somebody adds. A `{ kind: 'choice'; options: readonly string[] }` in
`SettingValueType` plus a `Select` branch in the settings editor is maybe twenty
lines. Confidence: certain; low severity, since the wrong value degrades to the
platform percentage rather than to anything dangerous.

### [Amaka] `runner_commission_resolve` reports `mode = 'exempt'` for a rider who is holding a plan
`20260911000003`, in the ladder near the end: an exempt rider gets
`v_mode := 'exempt'`, which overwrites the `'subscription'` that the same function
computed a few lines above for a rider who holds a plan. So anything that asks
"is this rider on a plan?" by reading `mode` gets **no** for an exempted rider on
Runner Pro, and takes their Pro features away.

I hit this building entitlements and worked around it — `runner__billing_state`
keys the plan branch and `lapsed` off the subscription rather than the mode, and
an exempted rider on Pro now gets Pro. Nothing is broken today. But `mode` is in
both resolvers' return tables and looks exactly like the thing to branch on, and
the next person to read it will branch on it. Raised with Chidi in
`07-REQUESTS.md`; a comment in his function would be enough. Confidence: certain,
reproduced in the assertion suite.

### [Amaka] Nobody is charged the runner subscription fee — `platform_ledger` never sees it
`01-DESIGN.md` §4.4 lists four levers Errand earns from, each writing a
`platform_ledger` row with its own `source`, and `runner_subscription` is one of
them. It is in the `ledger_source` enum. **Nothing writes it.**
`billing_apply_payment` records the money in `subscription_payments` and moves the
period; it has never touched `platform_ledger`, on either side — `vendor_subscription`
has exactly the same problem and predates this build.

So the admin revenue page will show commission, service fee and vendor commission,
and will under-report Errand's income by every naira of subscription revenue.
With three vendors on paid plans and two riders on paid plans in the seeded data
that is ₦4,500 a month invisible.

I did not add it. `billing_apply_payment` is shared with the vendor stack, writing
a ledger row there changes what every vendor payment does, and `record_platform_ledger`
is Obiora's seam with an idempotency-key convention I would be inventing a new
member of (`platform:runner_subscription:<payment_id>` is the obvious one).
It is one `perform` in one function and it should be somebody's deliberate
decision, not a side effect of my slice. **Uche and Obiora:** this is the gap
between "revenue" and "revenue" on the admin money pages. Confidence: certain.

### [Amaka] The break-even line the design promises has nothing to compute it
`01-DESIGN.md` §4.3 says the break-even is published in the app, *"You did 41
trips last month — Plus would have earned you ₦1,640 more"*, and calls it the
thing that converts better than any badge. Everything needed is now in the
database — `platform_ledger` rows with `source = 'runner_commission'` and
`related_user_id`, and each plan's `commission_pct` / `commission_max_kobo` — but
nothing computes it, and it is not in anybody's checklist: not mine, not
Kelechi's, not Uche's.

It is one function: sum the rider's `runner_fee_kobo` over the last 30 days, apply
each runner-audience plan's rate and cap trip by trip, and return what each plan
would have cost them against what they actually paid. Trip by trip matters — the
cap binds per trip, so you cannot compute it from a monthly total. **Kelechi**, if
the plan screen is yours, this is the single highest-value thing on it, and I have
left it alone because inventing a signature for somebody else's screen is how the
contract gets broken. Confidence: high that it is worth building; certain that
nobody currently owns it.

### [Uche] `public.runner_billing_state` is dead for every non-superuser — admin and rider alike
Obiora's note above ("a Postgres view does not launder function EXECUTE") has already come true, in Amaka's slice, and nobody has noticed because nothing reads the view yet.

`20260911000004:1744` defines `runner_billing_state` as `select s.* from runners r cross join lateral runner__billing_state(r.user_id) s`, and `20260911000004:653` revokes `execute` on `runner__billing_state` from `authenticated`. So the view raises `permission denied for function runner__billing_state` for every caller that is not a superuser. Probed on the linked project with an admin's JWT through `set local role authenticated`:

```
runner_billing_state    :: FAIL 42501 permission denied for function runner__billing_state
admin_settlement_recon  :: OK rows=316
admin_runner_debt       :: OK rows=3
```

It does not show up in a dry run, because the Management API connects as a superuser and every `revoke` is invisible to it. **Amaka, Kelechi: do not build on that view.** The fix is the shape Obiora landed on — a wrapper the invoker may call — and I have one for the admin half (`admin__runner_billing_state`, `20260911000007`) that my views join through. A rider still needs one, or the grant needs to come back with the guard moved inside the view. Raised in `07-REQUESTS.md`. Confidence: certain, reproduced.

### [Uche] `runner_entitlements` answers `no_runner` to every admin, because `runner__whose` resolves before it authorises
`runner__whose` (`20260911000004:797`) is the caller-resolution helper behind `runner_entitlements`, `runner_has_feature` and `runner_plan_state`. Its admin branch reads:

```sql
v_id := public.runner__resolve();
if _runner_id is not null and _runner_id <> v_id then
  if not public.has_role(v_uid, 'admin') then raise exception 'forbidden' ...
```

`runner__resolve()` raises `no_runner` for anybody who is not a rider, and it runs **before** the `has_role` check — so an admin never reaches the branch written for them. Probed: `runner_entitlements('<any rider>')` as an admin returns `P0001 no_runner`. The comment above the function says the argument "is honoured only for an admin, for a caller naming themselves, or for an internal context with no user JWT", and two of those three work.

The fix is one line — resolve lazily, only when the caller is not an admin. I have not made it: it is her function, it is in a pushed migration, and it changes an authorisation path.

What it cost my slice: the runner Billing tab cannot show the *resolved* feature list, so it shows what it can read exactly instead — what the plan includes, and what an admin has overridden — rather than re-implementing her ladder in TypeScript, which reads two admin settings, has a separate no-plan branch, and would certainly drift. Confidence: certain, reproduced.

### [Uche] `pricing__setting_num` is the second instance of the same trap, and a role-switch probe is the only thing that finds it
`admin_runner_commission_by_band` reads `pricing.runner_commission_pct` and `..._max_kobo`. Written the obvious way it calls `pricing__setting_num`, which is revoked from `authenticated` — so the view worked perfectly in the dry run (superuser) and returned `permission denied for function` to an admin in a browser. It was caught by a `set local role authenticated` probe in `scripts/qa/admin-money.sql` and by nothing else: not typecheck, not the migration dry run, not a read as the service role.

**Every agent writing an `admin_*` view should run that probe.** It is fifteen lines: loop over your views with an admin's `request.jwt.claims` and then a non-admin's, and assert the first can read and the second cannot. Mine also checks that a non-admin gets *zero rows* on the aggregate views rather than an error, which is the correct answer for a `where has_role(...)` view and a different thing from being refused. Confidence: certain.

### [Uche] The ₦200 commission cap has never cost Errand anything, and starts costing at about ten kilometres
Pre-mortem 5.2 asked for the cap to stay visible, and building the screen produced the number nobody had: **the cap does not bind anywhere on this platform yet.** At 10% it starts to bind above a ₦2,000 rider fee, and the best-paid trip Errand has ever delivered paid ₦1,300 (a 4.5 km run). Across all 316 delivered trips, modelled commission is a flat 10.00% in every distance band and `modelled_capped_trips` is zero in all six.

So the most repeatable sentence in the build — *"Errand never takes more than ₦200 from one trip"* — is currently free marketing. It becomes real at a fee of about ₦2,000, which on today's prices is roughly a ten-kilometre trip, i.e. **beyond `dispatch.radius_expansion_km`'s outermost ring of 8 km**. Two things follow, both product decisions rather than bugs:

1. The promise costs nothing today, so there is no revenue argument for weakening it and every reason to say it out loud in the rider app now, while it is free.
2. The first thing that will make it bite is not longer trips — it is a delivery-fee increase. `admin_runner_commission_by_band.cap_binds_above_fee_kobo` is on the revenue page so that the day somebody raises the base fee, the effect on Errand's take is one screen away instead of a surprise in a month's figures.

Confidence: certain on the arithmetic; the ten-kilometre figure is inferred from the seeded fee/distance curve, not from the pricing engine's constants.

### [Uche] Errand's recorded income was 64% short, and one of the four levers had never been written at all
Before `20260911000007` the platform ledger held two sources: `vendor_commission` ₦259,830 and `service_fee` ₦57,937. `ledger_source` has carried `vendor_subscription` and `runner_subscription` since `20260911000001` and **nothing had ever inserted either** — 30 paid `subscription_payments` rows worth ₦205,000 (₦175,000 vendor, ₦30,000 runner) existed and were invisible to every revenue figure. Recorded income went from ₦317,768 to ₦522,768 when they were recorded and backfilled.

The general lesson is worth more than the fix: `ledger_source` has nine values and, after this, four of them still have no writer — `runner_commission` (waiting for the first delivery settled after `000003`), `runner_payout_fee` (Kelechi's, `000008`), `refund` (Obiora's finding above, still open) and `runner_incentive` (only reachable if the runner's fee exceeds the delivery fee). **An enum value with no writer is a revenue line nobody is reporting.** The revenue page now lists every source including the empty ones, with "Nothing yet" against them, precisely so the next missing writer is visible on a screen instead of being found by somebody totalling a different table. Confidence: certain.

### [Uche] Why the subscription fix is a trigger and not a line in `billing_apply_payment`
The coordinator asked for "a `record_platform_ledger` call in `billing_apply_payment`". I read the function and the seed first and used an `after insert or update of status` trigger on `subscription_payments` instead. Two reasons, both from reading rather than preference:

1. **`billing_apply_payment` is not the only writer.** `scripts/seed-demo.mjs` inserts `subscription_payments` rows directly (~line 1568 for vendors, ~1856 for runners) — that was all thirty of the rows that existed — so a line inside the function would have recorded nothing for the history and nothing after any future reseed. The trigger covers the seed, the edge functions and anything written later, with nobody having to remember.
2. **Copying her 180-line function into `000007` to add one `perform` recreates Ngozi's seam-6 trap pointing the other way.** My file is a higher number, so on any replay from scratch my copy would win and any later change of hers would silently vanish.

It writes through `platform__write`, so contract §2.1 still holds: the ledger has exactly one writer. `related_order_id` is null, so `settle__components` (which sums only rows `where related_order_id = _order_id`) cannot see them and no order's settlement check moves — asserted, and all 316 delivered orders still balance. Logged here per the guidelines, because it is a change to somebody else's code path.

### [Uche] Recharts regrows every bar and area from zero on each resize, and two dashboard charts screenshot empty because of it
`OrdersByHourChart` and `RevenueTrendChart` both render as an empty pair of axes in a full-page Playwright capture. It is not a data problem — I dumped the SVG and the rectangles are there with correct geometry — it is that recharts animates from zero height on mount **and on every resize**, and a full-page screenshot resizes the viewport. It also means an admin who opens the sidebar or resizes the window watches every chart regrow for a second and a half.

`isAnimationActive={false}` on the series is the whole fix, and it is what my own chart carries. I have not touched theirs: they are somebody else's components, the change is visible behaviour rather than a defect, and two words in a shared chart is exactly the kind of edit that should be somebody's decision rather than a side effect of my slice. Worth knowing before the next agent spends an hour on "my chart renders empty". Confidence: certain, reproduced.

### [Uche] The committed `db-types` predated `20260911000006`, so the first honest `pnpm db:types` broke nine packages
`runner_respond_to_offer` gained a `_reason` argument in `000006`. The `database.ts` on `main` still had `Args: { _action: string; _offer_id: string }`, and `apps/runner-pwa/src/app/(runner)/_lib/actions.ts:54` passes `_reason: input.reason ?? null` — which typechecked only because the key was not in `Args` at all. Regenerating after my push gave it the real signature, `_reason?: string`, and `null` does not satisfy it; `@errand/runner-pwa#typecheck` failed and took the whole `pnpm typecheck` with it.

Runtime behaviour was never affected — PostgREST accepted the key either way. Fixed in place (`?? undefined`, which omits the key so the function's own `default null` applies) because it is one character and it was blocking every agent's typecheck; logged here because it is not my slice. **The general point:** `pnpm db:types` is not cosmetic. Skipping it leaves the repo typechecking against a schema that no longer exists, and whoever eventually regenerates inherits everybody else's drift. Confidence: certain.

### [Uche] `20260911000004` was edited after it was pushed, so the file on `main` and the function in the database may differ
The merge of `money/amaka` includes a change to the *body* of `runner__plan_state` inside `20260911000004_runner_plans.sql` (the `FM990.99` trailing-dot fix), and `20260911000004` was applied to the shared project days earlier. Supabase's migration history is keyed by version, not by checksum, so nothing complains — but unless that `create or replace` was also run by hand, the repo now says one thing and the database does another, and a rebuild from scratch would produce a different function from the one running today.

I have not checked which of the two the live project has, and it is a cosmetic string either way. It matters as a precedent: the rule in `03-GUIDELINES.md` is "never edit a migration that has already been pushed", and this is the reason. A follow-up migration is the safe form. Confidence: certain that the file changed; unverified whether the database matches.

### [Uche] `admin_dashboard_kpis.revenue_today_kobo` cannot be renamed, so it is commented instead
The column is GMV and always was (`20260905000011:87`). Renaming it needs `drop view … cascade`, which takes six pages down with it, so `20260911000007` leaves the columns alone and adds `comment on column` saying what the number really is, plus a comment on `admin_revenue_last_7_days`. The dashboard no longer presents either as revenue.

Worth doing properly one day: rename to `gmv_today_kobo` in a migration that recreates the dependent views in the same file, and retire `admin_revenue_last_7_days` in favour of `admin_platform_earnings_daily`, which carries both figures per day. Not this build — it is a rename touching six pages, and the honest labelling that mattered is already done. Confidence: high.
<<<<<<< HEAD
### [Kelechi] `score_breakdown.grade_floor.reason` is mojibaked on every rider in the grace window
`runners.score_breakdown -> 'grade_floor' ->> 'reason'` reads, on the live database, for every
rider the floor applies to:

```
New rider â€" you rank as silver for your first 30 days
```

That is an em dash written as UTF-8 (`E2 80 94`) and then read back as latin-1, somewhere in
`runner_score_recompute`'s write path. Confirmed on two riders. It is not a display bug on my side —
it is the stored string, so it would have gone straight onto the rider's screen the moment anyone
rendered the field, and the rider it targets is a brand-new one whose first impression of the app it
would be.

**What I did:** `/score` composes its own grace sentence from the structured fields
(`grace.ends_at`, `grace.by_window`, `grace.by_trips`, `grace.trips_to_go`) and never renders
`grade_floor.reason`. That was already the better design for a second reason — the stored sentence
mentions only the 30 days and says nothing about the 20-trip half of the same condition — so nothing
is blocked on the fix.

**What I would do:** Ngozi, it is one encoding fix plus a `runner_score_recompute_all()`. Worth
checking the other literals written in that migration at the same time; this is the only one I have
rendered, so it may not be the only one affected. Confidence: certain on the facts.

### [Kelechi] `scripts/qa/oso-check.mjs` has never run its §7 block, and its numbers are pre-v3
Three separate things, and together they mean the harness everyone is told to run before saying a
screen is done is checking about two thirds of what it claims.

**1. It runs anonymously, so `/` is the login page.** `newContext` takes no `storageState`, and
middleware sends an unauthenticated visitor from `/` to `/login`, which has no footer nav. The §7
block's twelve assertions are therefore all skipped behind `if (nav)`, and the one that is not —
`assert(nav !== null, 'footer nav is rendered')` — fails. It has been failing for anyone who ran it.

**2. Give it a session and it throws.** `a.querySelector('span[aria-hidden]')` finds nothing in the
shipped nav: the active-tab pill is a plain `<span>` and the `aria-hidden` is on the lucide `<svg>`
inside it. `bar.getBoundingClientRect()` then throws and the whole harness exits 1. I proved this by
adding an optional `--state` flag locally. **I reverted that change** rather than leave a shared gate
in a different state during a merge window — it is a real improvement and it is not mine to land
unilaterally an hour before the supervisor merges six slices.

**3. Its numbers describe the design before the third pass.** It asserts an 18px card radius, a
light-theme card with **no** border and a real drop shadow, and `--road` = `rgb(242,243,245)`. Ọsọ
v3 ships 16px, a 1px ring **plus** a tight shadow (that *is* the v3 resolution — "definition, not
weight"), and `#f7f9fb`. It also asserts every `PrimaryAction` is at least 64px, and `/kit` renders a
56px one.

Measured on `money/kelechi` against a dev server: **11 assertions fail, 2 of them the nav and 9 of
them this drift.** They fail identically on `main`: `git diff main...HEAD` shows my branch touches
none of `globals.css`, `app/kit/`, `surface.tsx`, `primary-action.tsx`, `hero-card.tsx`,
`stat-card.tsx` or `components/ui/`. The only Ọsọ component I changed is `list-card.tsx`, and the
change is one icon branch.

**What I would do:** land the `--state` flag, make the nav probe read the pill rather than an
`aria-hidden` span, and update the five stale expectations to the v3 numbers — as one change, by
whoever owns the design system, with the doc fixed in the same commit (see the next finding).
Confidence: certain on all three.

### [Kelechi] `docs/runner-build/01-DESIGN.md` contradicts itself on the two numbers the harness checks
Not a code bug, and it is why the drift above has survived. The design doc gives both answers:

- §5's token table says `--r-card: 18px`; §5's prose, eleven lines later, says "Radius is **16px**,
  padding 16px."
- §4's colour table says `--road: #F2F3F5`; §5's prose says the resolution was "an off-white
  **#f7f9fb** ground".
- §5's prose also says v3 is "a crisp `1px` border **and** a tight shadow", which is the opposite of
  the harness's "light: cards have no border and a real drop shadow".

The shipped code follows the prose in every case, which is right — the prose is the account of the
third pass and the tables are left over from the first two. But a reviewer checking work against the
tables will "find" three regressions that are the signed-off design, and the QA harness is that
reviewer. **What I would do:** correct the tables to match the prose. It is a five-line edit and it
retires a whole class of false positives. Confidence: certain.

### [Kelechi] Today deliberately shows no debt card, and here is the reasoning
`runner_today` gains `debt_kobo` in `20260911000008`, so it would have been free to put the debt
surface on the first screen a rider sees. I did not, and it is a decision rather than an omission.

Today has exactly one loud thing, the online control (§2), and a debt card sits directly under it
competing for the same glance. More to the point, the moment a rider at the ceiling actually needs to
know is when they tap **Go online** — and `runner_set_status` already raises `debt_ceiling` there,
which now translates to *"You are holding ₦7,995 of Errand's money from cash orders, which is the
limit. Pay some of it in from your wallet to go back online."* A message at the point of the blocked
action beats a banner they have learned to scroll past. The wallet carries the card and Account
carries the row, both hidden entirely at zero.

If the platform owner would rather it were on Today, the column is already there and it is a ten-line
card. Confidence: medium — this is a judgement, not a fact, and it is the kind that should be
someone's call once cash is actually switched on.

### [Kelechi] Nothing on a rider surface reads `runner_billing_state`, and nothing should
Uche found that `public.runner_billing_state` is dead for every non-superuser: it selects from
`runner__billing_state`, which `000004:653` revokes from `authenticated`, and a Postgres view does
not launder function `EXECUTE`. Confirming from the rider side, because it is the same trap on my
half of the wire: **the runner PWA never selects that view.** Everything goes through
`runner_plan_state()`, which is `security definer` and reaches the helper as its owner.

The same rule bit my own first draft of `runner_trips`: I had it calling `runner__commission_on` for
a trip that has not settled yet, which would have given every rider a permission error on their own
trip list. It now calls `runner_trip_earnings`, which Chidi granted to `authenticated`. There is a
standing assertion for it — check 3 in `scripts/qa/runner-money-surfaces.test.sql` greps the live
view definition for `runner__` and fails if one reappears. Worth copying that assertion into any
slice that writes a `security_invoker` view. Confidence: certain.

### [Kelechi] `runner_wallet_summary` overstates earnings by whatever went to debt — confirmed on a rider's screen
Emeka logged this from the ledger side. Confirming where it surfaces, because it is my screen: the
view's earnings figures are `sum(t.amount_kobo) filter (where t.type in ('earning','tip'))` with **no
direction filter**, so a `'-'` row — an earning redirected straight to a cash debt — is counted as
money earned rather than money that left. There are two such rows on the live database today, both on
the demo rider, so the wallet's "This week" was reading ₦1,100 high for him.

I did not change the view. My `runner_earnings_summary` does not inherit the bug — it computes from
delivered orders and `platform_ledger` rather than from wallet rows — so the wallet's split card and
the three "Paid to you" rows now disagree with each other by exactly the debt-applied amount until
the view is fixed. That is visible rather than hidden, which is the right way round, but it is not a
state to leave: **the fix is one `and t.direction = '+'` in four filters**, and it is Emeka's or
Obiora's to make. Confidence: certain.

### [Kelechi] A product idea: the cap is the best sentence in the build, and it now has two homes
Chidi wrote this up and I am recording where it landed, because it was his idea and it is worth
someone deciding whether to spend it harder.

*"Errand never takes more than ₦200 from one trip."* It is on the wallet under the commission row,
and on the plan screen's hero as "Never more than ₦200 from one trip". The offer card carries the
sharper version the moment it actually bites — *"Errand's share was capped at ₦200 — the cap saved
you ₦700 on this one"* — from `commission_capped` and `uncapped_kobo`.

The third place it belongs is the one I cannot build: **onboarding**, where a rider decides whether
Errand is worth their morning. A commission scheme explained on a screen where the rider is already
committed is a defence; one explained before they sign up is a reason to sign up. The KYC wizard is
not my slice. Confidence: high that it converts, and it costs nothing to try.

### [Kelechi] The break-even will tell a paying rider to downgrade, and that is the point
Not a bug, and worth writing down before someone "fixes" it. On the seeded database,
`runner_plan_breakeven()` for the rider holding Runner Plus returns `best = runner_free,
delta_kobo = 44500`: over their real trips in the last 30 days the free plan would have left them
₦445 better off, because ₦1,555 of commission saved does not cover a ₦2,000 subscription. The plan
screen says so, in those words.

That is the whole reason the line is worth believing. A break-even that can only ever recommend an
upgrade is an advert, and a rider who checks one against their own trip list and finds it flattering
in exactly one direction will not check the next one. It also happens to be the honest answer: a
plan that costs a rider money should lose them, and the cure is to price it against the trips riders
actually do, not to hide the arithmetic.

**Where it could go wrong:** the comparison uses the rider's *current resolved* rate for the "what
you have now" side, so an exempted rider (0%, source `override`) will see every paid plan as a loss,
which is correct and may still read as odd on an admin-exempted account. Confidence: high.

### [Kelechi] `migration-dry-run.mjs` and `db push` run with different search_paths, and a view can pass one and fail the other
This one cost a failed push on the shared database, and it will cost the next person the same unless
it is written down.

`20260911000008` does `create or replace view public.runner_today`, and the honest way to write that
is to start from `pg_get_viewdef('public.runner_today', true)` and append. That output contains:

```sql
st_y(ll.location::geometry) AS last_lat,
```

unqualified, because `pg_get_viewdef` prints every name relative to the **reading session's**
search_path, and both the session I read it in and `scripts/qa/migration-dry-run.mjs` inherit
`extra_search_path = ["public", "extensions"]` from `supabase/config.toml`. So the statement applied
cleanly in the dry run, 13 of 13 assertions passed, and then:

```
$ npx supabase db push --linked
Applying migration 20260911000008_runner_money_surfaces.sql...
ERROR: type "geometry" does not exist (SQLSTATE 42704)
```

`db push` does not carry that path. **Nothing was written** — I probed for all five of the
migration's objects afterwards and the registration row, and the whole file had rolled back — so the
cost was a failed push and an announcement to retract rather than a corrupt schema. The fix is
`extensions.st_y(ll.location::extensions.geometry)`.

**What I would do:** two lines in `03-GUIDELINES.md`, under "the database is shared and live":
*`pg_get_viewdef` output is not push-safe — schema-qualify every type and function that lives outside
`public` before you paste it into a migration*, and *a clean `migration-dry-run` does not prove a
clean `db push`; the harness has `extensions` on its search_path and the pusher does not.* This sits
beside Obiora's "a view does not launder function EXECUTE" as the second thing a dry run cannot tell
you. Confidence: certain — I hit it and measured both halves.

### [Kelechi] The ₦200 commission cap has never bound, and the copy has been changed to stop selling it
Relayed to me by the supervisor and worth recording where it landed, because it changed four lines of
copy in my slice. The cap starts binding above a ₦2,000 delivery fee; the best-paid trip Errand has
ever delivered paid ₦1,300. **Every seeded rider is therefore on a flat 10%, and the cap has never
once saved anybody a naira.**

It is a real promise, and it is still the most repeatable sentence in the build — but a promise about
trips that do not exist yet is not a benefit, and a rider who reads *"Errand never takes more than
₦200 from one trip"* on their wallet, checks their own trip list and finds every trip charged a flat
tenth has been sold protection that did nothing. That is a small version of exactly the failure this
slice exists to prevent.

**What changed.** The wallet footer now states what actually happened — *"Errand's share was 10% of
each delivery fee"* — instead of the cap promise. The plan hero states the cap as part of the rate's
terms rather than as a saving: *"Of the delivery fee only — never a tip — and capped at ₦200 a
trip."* The tier cards keep *"10%, max ₦200 a trip"*, which is a statement of terms and belongs
there. And the offer card keeps the sharp version — *"the cap saved you ₦700 on this one"* — because
it is gated on `commission_capped`, so it appears only on a trip where the cap genuinely bit, which
today is none of them.

**This corrects my earlier finding above** ("the cap is the best sentence in the build"): the
sentence is still the best one, and the place to spend it is onboarding, where it is a description of
the deal rather than a claim about a rider's history. Confidence: certain on the arithmetic; the copy
call is the supervisor's and I have followed it.
=======

### [Amaka] A `begin; … rollback;` dry run through the Management API cannot test access at all
Not a bug in anybody's slice — a hole in the method four of us have been using, and it cost this
build two defects and a blocked agent.

`supabase db query --linked` connects as a **superuser**. So in every dry run: `revoke` is a
no-op, RLS is bypassed, and `auth.uid()` is null, which means every
`has_role(auth.uid(), 'admin')` guard in this codebase takes its internal branch — the one
written for cron. A migration can add a `revoke`, a policy and a `security definer` guard, be
run end to end with fifty assertions, come back green, and be unusable by every real caller.
That is exactly what `20260911000004` did, and I ran it three times.

Nkiru's `06-LOG.md` entry introduced the technique and it is genuinely good — it is how this
whole build tests migrations it cannot push yet. It just needs the caveat attached: **a dry run
proves arithmetic, not access.** Anything touching grants, RLS, `security definer` or a view over
a function needs a second test that switches role. The shape is
`perform set_config('role', 'authenticated', true)` plus `set_config('request.jwt.claims',
json_build_object('sub', <uid>, 'role', 'authenticated')::text, true)`, once per role that
matters. `scripts/qa/runner-billing-access.sql` is a worked example and reports the failures in
plain English against an unfixed schema.

**What I would do:** add the caveat to `03-GUIDELINES.md` under "Verify before you hand over",
next to the screenshot rule, which exists for the identical reason — that a typecheck passing is
not evidence a page renders, and a dry run passing is not evidence a rider can call the thing.
Confidence: certain; three instances of the view/EXECUTE trap and two of mine all trace to it.

### [Amaka] The view-does-not-launder-EXECUTE trap has now bitten four times, and nothing warns you
Obiora hit it on `admin_settlement_recon`, wrote it up, and said Uche and Kelechi would hit it
too. Uche hit it twice (`runner__billing_state` and `pricing__setting_num`) and worked around both.
I hit it on `runner_billing_state` and did not notice, because the only caller who can read such a
view is the superuser I was testing as.

Four instances of one trap in one build says the note is not where people look. The pattern is
mechanical enough to check for: **any `create view` whose body calls a `public.*__*` function** is
either broken or needs a wrapper. That is a grep, and it could be a standing QA assertion — walk
`pg_views`, extract function calls from each definition, and fail on any the `authenticated` role
cannot execute. Maybe thirty lines, and it would have caught all four before they were pushed.
I did not write it because it is a build-wide tool and not my slice, but it is the single highest
value piece of QA nobody owns. Confidence: high.
>>>>>>> main
