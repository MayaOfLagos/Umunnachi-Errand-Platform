# Chinaza — catalogue and browsing

The customer app's home, category, vendor and search pages all render `apps/customer-pwa/src/data/*.ts`. Twelve real vendors, 35 menu items and 55 inventory items have been in the database the whole time.

Migration: `supabase/migrations/20260912000002_catalogue_reads.sql` — **only if you actually need a view.** Prefer querying what exists.
Branch: `checkout/chinaza`

## What you own

- **Home** — open vendors near the customer, categories, market-day context
- **Category** and **vendor** pages — real menus, prices in kobo, availability, ratings
- **Search** — vendors and items
- **Deleting the fixtures you replace.** `categories.ts`, `menu.ts` and `vendors.ts` go once nothing imports them. A fixture left sitting beside real data is how a page silently regresses later.

## What matters

**Prices come from `menu_items` and are formatted with `formatNaira`.** Never build a currency string by hand — the ₦ glyph needs the `latin-ext` subset, and getting that wrong has already cost this project a round of rework.

**A closed vendor must look closed**, and an unavailable item must not be addable to a cart. The vendor app already models opening hours, attendance and availability — read how it does it rather than inventing a second rule that will drift from the first.

**Browse as a real signed-in customer, not with the service role.** A page that works for you and fails for a customer is precisely the trap that bit the money build four times; `02-GUIDELINES.md` has the section on it. If you add a view, run `scripts/qa/view-execute-privileges.sql` before you push.

## Checklist

- [ ] Home, category, vendor and search on real data
- [ ] Fixtures deleted, with nothing importing them
- [ ] A `loading.tsx` skeleton per route, shaped like the real page — never a spinner
- [ ] React `cache()` for per-request memoisation, matching the existing convention
- [ ] `scripts/qa/view-execute-privileges.sql` returns zero rows if you added a view
- [ ] Screenshots at **360px**, then 320 and 430, in `reports/` — and actually looked at
