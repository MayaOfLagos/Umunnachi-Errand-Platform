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
