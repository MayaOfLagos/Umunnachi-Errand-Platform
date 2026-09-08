# Report — Zara · Menu, inventory, ratings

Branch: `vendor/zara` · Worktree: `C:\Users\DELL\errand_app-wt\zara` · Port: 3205

## Status

review as of 2026-09-08 09:55. Typecheck: green · Lint: green (0 warnings) · Prettier: clean · Last commit: `45f8744` fix: menu row stacks on mobile; disable Save while a photo uploads.

## What was built

- **`/menu`** — dishes grouped by `menu_section` (Starters/Mains/Sides/Drinks/Desserts/Combos/Other) on `vendor_menu` (`kind = 'menu'`). Each row: photo thumbnail, name, Popular/New/Spicy badges (from the view), price (`Money`), an optimistic `AvailabilitySwitch`, edit and delete icon buttons. "Add item" / edit open a `ResponsiveDialog` (`MenuItemDialog`): name, section, price (`MoneyField`), description, photo upload, an "Available today" switch. Delete is a `ConfirmDialog`. Everything through `vendor_upsert_menu_item` / `vendor_set_menu_availability` / `vendor_delete_menu_item`. Gated by `menu`.
- **`/inventory`** — stock grouped by the free-text category (`vendor_menu.section` for `kind = 'inventory'`, i.e. `category_tag`), local units rendered correctly throughout (`components/catalog/units.ts`: "13 custards", "0 tubers", "15 bags", …). Each row: photo, name, low-stock/out-of-stock badge, unit-aware quantity, price, a quick ±1 stepper (`vendor_adjust_stock`, optimistic with rollback), a "Adjust stock" dialog (delta stepper, restock/waste/return/correction type, optional reason, calls `vendor_adjust_stock`), a "Stock history" dialog (`vendor_inventory_events`, live-fetched on open), the same `AvailabilitySwitch`, edit, delete. Add/edit dialog (`InventoryItemDialog`): name, category, unit (all 15 `inventory_unit` values), price, opening/current stock, low-stock threshold, note, photo, availability. Gated by `inventory`.
- **`/ratings`** — read-only. Stat cards (average, last-30-days with trend vs. the prior 30, count, last-rated) from `vendor_ratings_summary`; a star-distribution bar chart with count/percent per star, each row a link that filters the list below via `?stars=n` (server-parsed, no client JS needed); tag-count badges; the rating list (stars, customer name, comment, tags, a link to the order) from `vendor_ratings`. Footer note: "Replying to ratings isn't available yet." Gated by `ratings` (the same feature key the sidebar already uses).
- **`src/components/catalog/`** — `menu-board.tsx`, `menu-item-dialog.tsx`, `inventory-board.tsx`, `inventory-item-dialog.tsx`, `stock-adjust-dialog.tsx`, `stock-history-dialog.tsx`, `ratings-board.tsx`, `availability-switch.tsx` (shared optimistic-toggle-with-rollback), `photo-upload.tsx` (shared vendor-media uploader), `number-field.tsx` (a plain integer RHF field — see Decisions), `units.ts`, `media.ts`, `types.ts`.

## Endpoints introduced or requested

| Kind   | Name                                                                                  | Status                | Notes                                                                                     |
| ------ | -------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------ |
| action | `upsertMenuItem`, `setMenuAvailability`, `deleteMenuItem` (`(vendor)/menu/_lib/actions.ts`) | implemented (local)   | wrap `vendor_upsert_menu_item` / `vendor_set_menu_availability` / `vendor_delete_menu_item` (`_kind: 'menu'`) |
| action | `upsertInventoryItem`, `setInventoryAvailability`, `deleteInventoryItem`, `adjustStock` (`(vendor)/inventory/_lib/actions.ts`) | implemented (local)   | wrap `vendor_upsert_inventory_item` / `vendor_set_menu_availability` (`_kind: 'inventory'`) / `vendor_delete_menu_item` / `vendor_adjust_stock` |

No new RPCs or views requested — everything needed already existed on `vendor_menu` / `vendor_inventory_events` / `vendor_ratings` / `vendor_ratings_summary`.

## Screenshots (looked at, not just taken)

All in `C:\Users\DELL\errand_app-wt\zara\.qa\shots\zara\` (git-ignored).

| Page / state | Files |
| --- | --- |
| Menu, Inventory, Ratings — 360/390/1440, light + dark (9 combos × 3 pages) | `{menu,inventory,ratings}-{360,390,1440}-{light,dark}.png` |
| Menu — add dialog, created, edited, delete confirm, final state | `menu-1-add-dialog.png` … `menu-5-final.png` |
| Inventory — created, quick stepper, adjust dialog, stock history, out-of-stock, toggle rollback, edit dialog, delete confirm, final state | `inventory-1-created.png` … `inventory-9-final.png` |
| Inventory — Add-item bottom drawer at 390px (mobile `ResponsiveDialog`) | `inventory-390-add-drawer.png` |
| Ratings — filtered by 4★ (`?stars=4`) | `ratings-2-filtered.png` |

## Actions exercised against seeded data

All on the QA vendor (Chef Obinna's Grill), via `.qa/vendor-state.json`:

- **Menu**: added "Zobo drink" (drink section, real photo uploaded to `vendor-media/<vendor_id>/menu/…`), toggled availability off/on, edited the name, deleted it (`ConfirmDialog`). Original 7 seeded items untouched in the final state.
- **Inventory**: created 3 items with distinct local units — Charcoal (bag), Suya spice mix (custard), Yam (tuber) — each with a real photo. Quick ±1 stepper on Charcoal. Full "Adjust stock" dialog on Suya spice mix (+4, restock, reason "Delivery from Eke market") — confirmed in its stock history (`+5 custards · now 13 custards`, plus the opening-stock event). Drove Yam to zero via the adjust dialog (removed 3, reason "Used the last of it") — the DB trigger flipped it to unavailable automatically, badge changed to "Out of stock". **Rolled back the availability switch**: clicked "available" on the zero-stock Yam, watched it optimistically flip on, then snap back off with a toast "Could not update availability / Out of stock." (the RPC's real `out_of_stock` guard, translated). Edited Yam's name, deleted Charcoal.
- **Ratings**: confirmed the 4★ distribution link filters the list to "4-star ratings (7)" and highlights the active row.
- **Audit**: every action above has a matching `vendor_audit_log` row — confirmed directly (`menu.item_created/updated/available/unavailable/deleted`, `inventory.item_created/updated/deleted`, `inventory.stock_adjusted`), each RPC-audited (no direct table writes).

## Decisions I made alone (review these)

- **No "linked inventory item" field on `/menu`.** The task brief asked for a menu item to link to an inventory item (for a low-stock mark). `menu_items` has no such column and `vendor_upsert_menu_item`'s payload doesn't accept one — building it client-side would silently do nothing. Logged in `08-FINDINGS.md`; flagging here in case a future migration adds `menu_items.linked_inventory_item_id`.
- **`components/catalog/number-field.tsx`** — a small local integer field for react-hook-form. The kit's `InputField` spreads `{...input} {...field}` in that order, so `field.onChange` (which hands back the raw event) always wins over a custom `onChange`, which breaks a `z.number()` schema mid-typing. Same `Field`/`FieldLabel`/`FieldDescription`/`FieldError` frame as the kit, just with numeric coercion. Logged in `08-FINDINGS.md` since anyone adding a plain integer field elsewhere will hit the same thing.
- **`PhotoUpload` gained an `onUploadingChange` prop**, and both dialogs disable Save while a photo is mid-upload. Found this while exercising the create flow: a fast double-click on Save could submit before the upload finished, saving the item with `image_path: null` and leaving an orphaned file. Real product fix, not just a test-script workaround.
- **Inventory grouped by free-text `category_tag`, not a fixed enum** (unlike menu's `menu_section`) — that's what the schema gives for `kind = 'inventory'`. "Stock" is the fallback heading for uncategorised items.
- **Chef Obinna's Grill (the QA identity) had zero seeded inventory items** — a grill stall plausibly has no separate stock list. I added grill-relevant items (charcoal, suya spice, yam) through the UI itself so the create/edit/adjust/delete/rollback acceptance is exercised on the one authenticated session, rather than switching to a different vendor's credentials mid-task. `.qa/vendor-credentials.json`'s "Mama Chika's Store" has richer pre-seeded stock (8 items, varied units, a real low-stock row) if another agent wants a populated inventory without creating one — noted in `08-FINDINGS.md`.

## Known gaps / follow-ups

- `/menu`'s "linked inventory item" field (see Decisions) — needs a schema change, not a client fix.
- The reorder-within-a-section nicety ("Reorder within a section if cheap") wasn't built — `display_order` is set on create and otherwise left alone; drag-reorder would need a new interaction plus a batch of `vendor_upsert_menu_item` calls, and felt like scope creep against the acceptance bar. `display_order` is already exposed by the RPC if a follow-up wants it.
- `/inventory` currently carries 2 real items (Suya spice mix, Yam — out of stock) as leftover demo data from the exercise above, on top of the original 7 menu items (untouched). Fine to leave as realistic-looking data, or delete via the UI if a cleaner slate is wanted.

## Notes for the supervisor

- Two real product bugs found and fixed while exercising the create flow (see Decisions): the missing mobile stacking on `/menu` rows (names were truncating to a single character at 360/390px — screenshot review caught it, not typecheck) and the photo-upload race on Save. Both fixed and re-verified at all three widths, light and dark, no horizontal scroll.
- No seams into Tobi's, Nkem's or Femi's areas — only touched `src/app/(vendor)/{menu,inventory,ratings}/**` and `src/components/catalog/**`.
- Dev server stopped (port 3205 free).
