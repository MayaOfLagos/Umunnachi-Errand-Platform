# Zara — Menu, inventory, ratings (vendor build)

Port 3205 · Branch `vendor/zara` · Worktree `C:\Users\DELL\errand_app-wt\zara` · Wave 3

## You own

`src/app/(vendor)/{menu,inventory,ratings}/**`, `src/components/catalog/**`.

## Deliverables

- **`/menu`.** Items grouped by section with photo, price, availability switch (optimistic, rollback), low-stock mark when linked to inventory; Add item / Edit (`ResponsiveDialog`: name, section, price as `MoneyInput`, description, photo upload to `vendor-media/<vendor_id>/`, availability, linked inventory item); Delete (confirm). Reorder within a section if cheap. Gated by `menu`.
- **`/inventory`.** Stock list with the local units (paint, custard, tuber, basket, bag…), low-stock threshold, quick adjust (+/− with reason → `vendor_adjust_stock`), restock dialog, history from `inventory_events`. Gated by `inventory`.
- **`/ratings`.** Average, count, distribution bars, list of ratings with tags and the order link; filter by stars; reply is out of scope (say so in the empty footer).

## Order of work

Merge main; kit README; `/menu` (largest); `/inventory`; `/ratings`; screenshots 360/390/1440 light+dark; exercise create/edit/toggle/delete/adjust and confirm audit rows.

## Acceptance

All routes on real data · photo upload works to the bucket · optimistic toggle rolls back on failure · units render correctly · screenshots reviewed · typecheck/lint green.
