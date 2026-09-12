# Somto — order tracking

Migration: `supabase/migrations/20260912000005_order_tracking.sql` · Branch: `checkout/somto`

## What you own

- **Orders list** — real, live, with honest statuses
- **Order detail** — the timeline from `order_events`, the rider once assigned, and the money breakdown the customer actually paid
- **Live updates** as the order moves through the pipeline that already exists
- **Rating and tipping** on delivery — the `ratings` and `tips` tables are already there
- **Deleting `data/orders.ts`** once nothing imports it

## What matters

**Show the customer what they paid, itemised** — subtotal, delivery, service fee, tip. They paid it; they are entitled to see it. This is the customer-side counterpart of the rule that made the runner's commission line trustworthy: a figure someone has to discover by arithmetic is a figure they stop believing.

**Tips go 100% to the rider**, and the screen should say so wherever a tip is offered. That promise is enforced in settlement — `settle__runner_commission` structurally cannot touch a tip — so you can state it without hedging.

**An order at `created` is not placed** in any sense a customer would recognise; it is awaiting payment. Do not present it as though the vendor has it.

**`formatRelativeTime` has been wrong in this codebase before**: it clamped future dates to "just now", so a countdown read as time elapsed and a billing period ending in nine days read as already over. Elapsed floors, countdowns ceil.

## Checklist

- [ ] Orders list and detail on real data; `data/orders.ts` deleted
- [ ] Timeline built from `order_events`
- [ ] Itemised money breakdown of what was actually charged
- [ ] Rating and tipping wired to the existing tables
- [ ] A `loading.tsx` skeleton per route, shaped like the real page
- [ ] Live status without hammering the database — read the existing caching convention in `docs/` first; there is deliberately no data cache here and the reasons are written down
- [ ] Screenshots at **360px**, then 320 and 430, in `reports/`
