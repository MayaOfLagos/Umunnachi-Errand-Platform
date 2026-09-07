# Report — Adaeze · Commerce

Branch: `agent/adaeze` · Worktree: `C:\Users\DELL\errand_app-wt\adaeze` · Port: 3103

## Status

done as of 08:05. Typecheck: green · Lint: green · Prettier: applied · Dev server: stopped · Last commit: `0108479` (merge main into agent/adaeze; last content commit `d7a572a`)

## What was built

- **`/vendors`** — `DataTable` on `admin_vendors`: shop (name + verified check / featured star), owner (`UserChip`), market · village, rating, orders (7d), revenue (7d), status badge. Facets: category, market, village, status, verified. Search name/owner/phone. Header **New vendor** → `ResponsiveDialog` (name, owner `Combobox` searching profiles by name/phone, category `Select`, market/village `Select`, lat/lng inputs + "Use market location" helper, phone, tagline, hours, min order). Row actions: View · View menu · View orders (`/orders-all?vendor=`) · Verify/Unverify · Feature/Unfeature · Set commission (dialog, blank = platform default) · Suspend/Reinstate (`ConfirmDialog` with a required reason).
- **`/vendors/[id]`** — header (name, status/verified/featured, category, market·village, Edit vendor + More menu) and 5 tabs: **Overview** (info `DetailList`, KPI card, 30-day revenue `AreaChart` matching the dashboard's chart language), **Menu** (per-vendor table, inline availability switch, add/edit dialog), **Orders** (recent 30 from `admin_orders`, link to full list), **Ratings** (stars/tags/comments), **Payouts** (from `admin_payouts` filtered by owner).
- **`/menu`** — cross-vendor `DataTable` on `admin_menu_items` (the menu∪inventory view): item + photo thumb, vendor (link), section, price, availability switch (optimistic, rolls back on failure), stock + low-stock badge, updated. Facets: vendor, section, availability, low stock. Row selection + bulk toolbar ("N selected" → Set available / Set unavailable). Add/edit dialog shared with the vendor detail page.
- **`/categories`** — a plain `Table`, not `DataTable` (justified below): icon + name/description, slug, mapped vendor category, vendor count, enabled switch, up/down reorder, edit/delete. Delete is disabled (not just refused server-side) with an explanatory `aria-label`/`title` when vendors are mapped. A note callout links `fuel`/`parcels` visibility to their `features.*_category` flags in Settings.
- **`src/components/commerce/`** (shared across routes, per the task's own instruction) — `types.ts` (row aliases + label maps for `vendor_category`/`menu_section`/`inventory_unit`, which aren't in Amara's `lib/status.ts` registry), `menu-item-schemas.ts`, `menu-item-actions.ts` (`upsertMenuItem`, `setMenuItemAvailability`, `bulkSetMenuAvailability`, `deleteMenuItem` — genuinely shared by `/menu` and the vendor detail Menu tab), `menu-item-dialog.tsx`, `menu-availability-switch.tsx`.

## Endpoints used (all IMPLEMENTED by Obi — no open requests)

Views: `admin_vendors`, `admin_menu_items`, `admin_categories`, `admin_orders` (read-only, Okoro's), `admin_payouts` (read-only, Ngozi's), `ratings`/`profiles`/`markets`/`villages` (direct reads). RPCs: `admin_create_vendor`, `admin_update_vendor`, `admin_set_vendor_status`, `admin_verify_vendor`, `admin_feature_vendor`, `admin_set_vendor_commission`, `admin_upsert_menu_item`, `admin_set_menu_item_availability`, `admin_bulk_set_menu_availability`, `admin_delete_menu_item`, `admin_upsert_category`, `admin_delete_category`, `admin_reorder_categories`.

## Screenshots (looked at, not just taken)

All in `.qa/shots/`. Desktop = 1440×900, mobile = 390×844, dark = forced dark theme.

| Page / state | Desktop | Mobile | Dark |
| --- | --- | --- | --- |
| /vendors list | `vendors-desktop.png` | `vendors-mobile.png` | `vendors-dark.png` |
| New vendor dialog | `vendors-new-dialog.png` | `vendors-new-dialog-mobile.png` | `vendors-new-dialog-dark.png` |
| Commission dialog | `vendor-commission-dialog.png` | — | — |
| Suspend / Reinstate confirm | `vendor-suspend-confirm.png`, `vendor-reinstate-confirm.png` | — | — |
| Vendor detail — Overview | `vendor-detail-overview.png` (also `final-vendor-detail.png`) | `vendor-detail-mobile.png` | `vendor-detail-dark.png` |
| Vendor detail — Menu / Orders / Ratings / Payouts tabs | `vendor-detail-menu-tab.png`, `vendor-detail-orders-tab.png`, `vendor-detail-ratings-tab.png`, `vendor-detail-payouts-tab.png` (+ `vendor-detail-payouts-populated.png` for the non-empty case) | `vendor-detail-menu-tab-mobile.png` | — |
| Edit vendor dialog / More menu | `vendor-detail-edit-dialog.png`, `vendor-detail-more-menu.png` | — | — |
| /menu list | `menu-desktop.png` | `menu-mobile.png` | `menu-dark.png` |
| Add item dialog | `menu-add-item-dialog.png` | `menu-add-item-dialog-mobile.png` | `menu-add-item-dialog-dark.png` |
| Edit item dialog / bulk toolbar | `menu-edit-item-dialog.png`, `menu-bulk-toolbar.png` | — | — |
| /categories list | `categories-desktop.png` | `categories-mobile.png` | `categories-dark.png` |
| New/edit category, delete confirm | `categories-new-dialog.png`, `categories-edit-dialog.png`, `categories-delete-confirm.png` | `categories-new-dialog-mobile.png` | `categories-new-dialog-dark.png` |

I reviewed every one. One real bug was caught this way and fixed before commit — see below.

## Actions exercised against seeded data

All exercised through the real UI (Playwright against the running dev server) with the resulting row and `audit_log` row confirmed via a direct PostgREST query, then reverted so the seed's designed state is intact except where noted:

- **Create vendor** → picked a genuinely customer-only seeded user ("Nzube Obi") as owner; `vendors` row created, `user_roles` gained `vendor_owner` at that exact timestamp, `audit_log` row `vendor_created` with the full `admin_vendors` snapshot in `after`, toast shown. Test vendor + role grant deleted afterward via service key (cleanup only, not part of the audited flow).
- **Verify / Unverify, Feature / Unfeature, Set commission, Suspend (with reason), Reinstate (with reason)** — all five run once against "Nkwo Farm Produce" (a `pending_review` seed vendor): `vendor_verified`, `vendor_featured`, `vendor_commission_set`, `vendor_status_changed` ×2 audit rows confirmed in order, each with a toast. Left it `is_verified=true, is_featured=true, commission_pct=15, status=open` as the demo footprint (deliberate, like Chidi's and Ifeoma's).
- **Menu item create → availability toggle → edit → delete** on a real vendor ("Eke Market Fresh"): `menu_item_created` → `menu_item_availability_set` → `menu_item_updated` → `menu_item_deleted`, each audited, item gone at the end.
- **Bulk set availability** (2 real items → unavailable → available): `menu_items_bulk_availability` audit row with `changed: 2` each time. Caught and reverted a mistake where a later bulk-select accidentally re-selected two *other*, legitimately-unavailable seed items ("Bread · loaf" at 0 stock, "Suya combo") — put them back to `is_available:false` individually afterward so the seed's low-stock/unavailable demonstration rows weren't corrupted by my test run.
- **Category create → edit → delete** (a throwaway "QA Test Category"): `category_created` → `category_updated` → `category_deleted`, confirmed. **Delete refuses when mapped**: verified the Delete button is programmatically `disabled` for "Food" (5 vendors mapped) rather than relying on the RPC's generic `23503` message (which Amara's `lib/actions.ts` maps to a non-specific "other records depend on it" — I front-run that with a specific, accurate reason in the UI instead). **Reorder**: `categories_reordered` audit row confirmed; the categories are back in their original relative order.

## Bug found and fixed during this pass (via screenshots + code review)

- **Mobile grid blowout on the vendor Overview tab.** `vendor-overview-tab.tsx`'s `grid lg:grid-cols-3` (and its two flex column children) had no `min-w-0`, so CSS Grid sized the column to its content's min-content width (~430px) instead of the available ~358px on a 390px viewport, overflowing the page horizontally — a real "page body scrolls sideways" violation. Found by comparing `document.documentElement.scrollWidth` to the viewport width across every route and every vendor-detail tab (all clean now); the fix is three `min-w-0` classes, verified by re-screenshotting mobile before and after.
- **Combobox showed the raw JSON object** in the owner field after picking one via keyboard, because I'd only set `itemToStringValue` (used for filtering) and not Base UI's separate `itemToStringLabel` (used for the input's display text after selection). Two different props for two different purposes — easy to miss, confirmed by actually driving the dialog end to end rather than just screenshotting it in its initial state.
- **`min_order_naira` had no numeric validation and no rendered `FieldError`** — typing garbage would `Number()` to `NaN`, which `JSON.stringify` silently turns into `null`, so the RPC would quietly clear the vendor's minimum order instead of failing. Added a `.refine` (mirrors the existing lat/lng/commission pattern) and wired up the missing `FieldError`.
- Two small DRY cleanups from the code-reviewer pass: the icon-name→component map was pasted in both `category-dialog.tsx` and `categories-table.tsx` (now `categories/_lib/icons.ts`); the verify/feature toggle handlers were pasted in both `vendors-table.tsx` (list) and `vendor-header-actions.tsx` (detail) (now `vendors/_lib/use-vendor-toggles.ts`). Re-verified both call sites still work after the extraction.

## Decisions I made alone (review these)

- **`/categories` uses a plain `Table`, not the kit's `DataTable`.** It's a 6-row, manually-ordered list (up/down reorder into `sort_order`), not a paginated/sortable/filterable collection — `DataTable`'s URL-state machinery (page/sort/facets) has nothing to attach to here, and a numeric drag-to-reorder UI would be over-engineering for 6 rows. Still uses `EmptyState`/`ConfirmDialog`/`StatusBadge` from the kit, so it isn't a parallel table system, just a lighter one.
- **The owner field in the vendor form is locked (shown, not editable) on edit.** The contract says `admin_update_vendor` doesn't take `owner_id`, so this isn't optional — but I made the corresponding UI choice to render it as a fixed fact (a `UserChip` in a bordered box) rather than a disabled `Combobox`, since a disabled combobox reads as "temporarily can't edit this" rather than "this can never change here."
- **The vendor picker in the shared menu-item dialog stays locked on edit even though the RPC would allow reassigning an item's vendor.** Moving an item between shops is a data-fix operation, not a routine edit; locking it prevents "picked the wrong vendor by accident while editing the price" without losing any real capability (delete + re-add covers the rare legitimate case). The **inventory unit** field, by contrast, I left editable on edit (initially I'd locked it too, then reversed that during the code-reviewer pass — a unit typo is a completely ordinary edit and the RPC already supports it).
- **"Use market location"** doesn't read `markets.location` directly (it's a PostGIS `geography` that arrives as an unparseable hex string over PostgREST, and no view exposes market lat/lng). Instead it averages the `lat`/`lng` of existing vendors already in that market, from `admin_vendors` — a real proxy that happens to be more representative than a market's official centroid, and needs no schema change.
- **Category delete's disabled state is computed client-side from `vendors_count`**, not left to surface the RPC's raw `23503` error. Amara's shared error-mapper (frozen) turns every `23503` into a generic "other records depend on it," which is technically true but not `docs/agents/03-TASKS/Adaeze.md`'s "explain" bar — so the Delete button is `disabled` with an `aria-label`/`title` naming the exact vendor count, and the dialog never opens for a mapped category at all.
- Sort defaults: `/vendors` newest-first (`created_at desc`), `/menu` most-recently-touched-first (`updated_at desc`) — neither is specified by the task; both seemed like the most useful default for an ops console glancing at what changed.

## Known gaps / follow-ups

- `/orders-all` (Okoro's) doesn't exist yet, so "View orders" links to it are cast `as Route` per the typedRoutes convention; they'll resolve once that route lands — nothing to change on my side.
- The optimistic `MenuAvailabilitySwitch` and the Edit-item dialog read from two different pieces of state (the switch's own local state vs. the parent `rows` prop from the last server render). If an admin toggles availability and, within the same page load, opens Edit before the page revalidates, the dialog's "Available" default can be one step stale. This is the same pattern `AnnouncementActiveSwitch` + `AnnouncementDialog` already use on the merged `/announcements` page, not something I introduced — noting it because I hit it directly while writing a rapid-fire test script; a human clicking at normal speed won't notice it.
- Category reorder is optimistic with a rollback only on RPC failure, so two reorder clicks fired within the same fraction of a second (no realistic human does this, but my first test script did) can leave the *relative* order right but the exact `sort_order` numbers reflecting only the last completed request — functionally fine (the RPC always renumbers by array position) but worth knowing if another agent copies the pattern.
- No Igbo copy anywhere (matches the brief's non-goals for this run).

## Notes for the supervisor

- Everything landed after Obi's batches 1–3 and Amara's batches 1–2 were already on `main`; no schema or kit requests were needed beyond the pre-filed R-1 (all 13 RPCs + 3 views + `categories` table), which Obi had already fully answered before I started this session.
- Merged `main` twice: once at the start (`b3a001b`, bringing in Chidi/Ifeoma) and once at the very end (bringing in Emeka's `/runners`, `/customers`, `/roles`) — both clean, no conflicts, typecheck/lint green both times.
- Dev server (port 3103) is stopped. No temporary QA scripts left in `scripts/qa/` (only `login.mjs`/`shot.mjs`, which are Amara's harness).
