# Money build — brief

Read this, then `01-DESIGN.md` in full, then `02-CONTRACT.md` in full, then `03-GUIDELINES.md`, then your own file in `04-TASKS/`.

**Do not start writing code until you have read the contract. It is the reason eight people can work on one money system at the same time without corrupting it.**

---

## What we are building

Errand currently has no runner monetisation at all, and no record of what the platform itself earns. This build adds both, plus the machinery an admin needs to control a runner the way it already controls a vendor.

The audit that produced this build is summarised in `01-DESIGN.md` §1. Its four headline facts:

1. **The runner takes 100% of the delivery fee.** `runner_confirm_delivery` credits `delivery_fee_kobo` unchanged. No deduction exists anywhere in the schema.
2. **Errand has no account.** Commission is the arithmetic residue between what the customer paid and what was credited out. No row records it. Admin "revenue" is `sum(orders.total_kobo)` — that is GMV, the customer's money, overstating the business roughly ninefold.
3. **Cash on delivery would pay everyone twice.** Checkout offers it; settlement credits vendor and runner unconditionally and cannot even see how the order was paid.
4. **`delivery_fee_kobo` is both the customer's price and the runner's pay.** One column, so they can never differ — no promotions, no weather pay, no commission without moving the customer's price.

## What this build is not

It is **not** a redesign of the runner PWA. Ọsọ v3 is settled and signed off; new surfaces match it, they do not revise it. It is **not** a change to vendor billing behaviour, except that `priority_dispatch` — today a label attached to nothing — finally becomes real for vendors and runners at the same time.

---

## The shape of the answer

Four levers earn Errand money from the runner side, and every one of them writes an auditable row:

| Lever | What it is | Who controls it |
| --- | --- | --- |
| **Commission per trip** | A capped percentage of the runner's fee | Platform default + per-runner override |
| **Subscription** | A monthly plan that buys the commission down | Runner chooses; admin can assign or exempt |
| **Instant-payout fee** | Optional charge for same-minute withdrawal | Plan-dependent; next-day always free |
| **Tips** | **Never touched. 100% to the runner, always.** | Not a lever. Stated in the app. |

And the thing that separates one runner from another — the question behind "why do some riders at Item7Go get more requests" — is deliberately split in two:

> **Performance buys reach. Money buys rate and speed.**

A paid plan never lets a worse rider beat a better one to an order. Grade is earned and cannot be bought. This is the single most important product decision in the build, and `01-DESIGN.md` §4 explains why breaking it collapses delivery times and makes the app correctly hated.

---

## Non-negotiables

These come from the platform owner. Breaking one means the work comes back.

1. **Every secret lives in `.env.local` or Supabase function secrets.** Never in the database, never in `admin_settings`, never committed. Absolute.
2. **Money is integer kobo.** No floats anywhere in a money path. `numeric` only for percentages.
3. **Every mutation is an audited RPC.** Direct table writes to money tables are forbidden, including from the service role in app code.
4. **No browser dialogs.** Never `window.confirm` / `window.alert`. Our own drawer confirmation.
5. **Drawers, not centred dialogs**, for every modal on the runner PWA.
6. **Toasts:** admin uses `components/base/toast`; vendor and runner use `react-hot-toast`. Never sonner.
7. **shadcn is admin-only.** Runner and customer surfaces are pure Tailwind v4.
8. **Real SVG icons only** (`lucide-react`). No emoji as iconography.
9. **A matching skeleton for every new route**, shaped like the real page. Never a spinner.
10. **Plain English.** No Igbo strings in this build.
11. **Real seeded data end to end.** No stubs, no placeholder arrays, no `TODO: wire this up`.
12. **Ọsọ v3 for runner surfaces.** Read `docs/runner-build/01-DESIGN.md` before writing one line of runner UI.

---

## The invariant that makes this auditable

Learn this sentence. Every reviewer will check it against your work.

> **For every delivered order, the sum of every kobo credited out — vendor, runner, platform, debt — equals exactly what the customer was charged.**

Concretely, for order `O`:

```
O.total_kobo  ==  vendor_net + runner_net + tip + platform_take
                  + debt_applied + goods_budget
```

Two of those are not what you would guess, so read `settle__components` in `20260911000001` rather than assuming: **`debt_applied`** is earnings redirected to debt, not the cash a rider collected (contract §3.1b), and **`goods_budget`** covers custom errands, where there is no vendor and the subtotal is a shopping budget that is currently charged to the customer and credited to nobody.

`public.order_settlement_check(_order_id)` enforces it and is called at the end of settlement. If your slice moves money and that function starts failing, **your slice is wrong** — do not weaken the check.

---

## Who is building what

| Agent | Slice | Migration | Depends on |
| --- | --- | --- | --- |
| **Obiora** | Ledger & settlement core | `20260911000001` | — |
| **Nkiru** | Pricing engine | `20260911000002` | contract only |
| **Chidi** | Runner commission | `20260911000003` | Obiora's seams |
| **Amaka** | Runner plans & entitlements | `20260911000004` | Chidi's rate resolver |
| **Emeka** | Cash & the debt ledger | `20260911000005` | Obiora's seams |
| **Ngozi** | Score, grade & real dispatch priority | `20260911000006` | contract only |
| **Uche** | Admin control surface | `20260911000007` | all of the above (views) |
| **Kelechi** | Runner PWA money surfaces | `20260911000008` | all of the above (views) |

You own exactly one migration file. **You never edit another agent's migration, ever.** If you need a change in someone else's territory, it goes in `07-REQUESTS.md` and you carry on with the rest of your slice.

---

## Definition of done for your slice

- [ ] Your migration applies cleanly against the hosted project with `supabase db push --linked`
- [ ] `pnpm db:types` regenerated and committed
- [ ] `pnpm typecheck` passes across all 9 packages
- [ ] `pnpm lint` clean **for the packages you touched**. `packages/ui` cannot lint on `main` either — its script calls `eslint` and the dependency is not installed. That is pre-existing, is nobody's slice, and is not yours to fix; say so rather than ticking a box you cannot honestly tick.
- [ ] Every new RPC is `security definer`, sets `search_path`, resolves the caller itself, and writes an audit row
- [ ] Every new table has RLS enabled with policies written, not `using (true)`
- [ ] `order_settlement_check` still passes on every seeded delivered order
- [ ] Real seeded data exists for every new surface — run `pnpm db:seed:demo` and look
- [ ] Screenshots at **360px** for any runner UI, attached in `reports/`
- [ ] Your entry in `05-BOARD.md` is current
- [ ] Anything you found that is not your job is written into `08-FINDINGS.md`

Report to `reports/<your-name>.md` as you go. The supervisor reads it before merging.
