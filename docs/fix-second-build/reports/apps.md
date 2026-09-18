# Fix-second build — Apps report

Agent: Apps. Branch `fix2/apps`, worktree `C:\Users\DELL\errand_app-wt\fix2-apps`, from `main` at
`f8765ae`; `main` (with `fix2/riders`) merged in at `a64b57b`, no conflicts. Items A1–A7. All seven
shipped. No migration written, no request filed. Two machine crashes interrupted the work; after each,
`git status`/`git diff` showed every file intact and nothing was lost. Written 2026-09-18.

## Commits

| Commit    | Subject                                                                                               |
| --------- | ----------------------------------------------------------------------------------------------------- |
| `73859ba` | A1, A2, A5: reinstate to closed, Make visible, the wizard saves only changes, the lapse banner stacks |
| `e717738` | A6, A7: featured breaks a tie inside a distance band; a no-rider order says where the money is        |
| `e4f134c` | A3: seeded KYC files exist and item names stop repeating their unit, in the seed and live             |
| `ec47e30` | A4 fits /vendors in 1280px; A1 and A4 proven in the browser as the QA admin                           |
| `622eb5f` | A1 help text and A3 KYC file proven in the admin KYC tab                                              |
| `73286b5` | A2 holds while a save is queued; A5, A2, A3 proven in the vendor app                                  |
| `f1024bf` | A6, A7 proven: home ranks by band, a real R1 order says the money is back                             |
| `a64b57b` | Merge main (fix2/riders) into fix2/apps                                                               |
| `e91364c` | A3 names proven where people read them; gates green after merging main                                |
| (this)    | findings and this report                                                                              |

## A1 — Reinstate makes a stall `closed`; Make visible

`apps/admin-web/src/app/(admin)/vendors/_components/vendor-status-confirm.tsx` now takes an `action`
(`suspend`, `reinstate`, `make_visible`) and every one goes through `setVendorStatus` →
`admin_set_vendor_status`; nothing writes `vendors`.

- **Reinstate** on an approved stall (KYC approved, or grandfathered by `is_verified` — the RPC's own
  rule for `open`) asks for `closed`. Dialog: "Visible again. The owner opens it." Toast: "… is visible
  again, closed. The owner opens it."
- **Reinstate on a stall whose KYC was never approved asks for `pending_review`, not `closed`.** This
  narrows the contract on purpose: `closed` is unconditional in the RPC and would put an unapproved
  stall in front of customers (F1 forbids it) while its owner still cannot open it. Approving its KYC
  later moves it to `closed` on its own (F2). No live stall is in this state. Written up as a finding;
  one line to change if the supervisor wants `closed` regardless.
- **Make visible** is offered, beside Suspend, for a stall at `pending_review` whose KYC is approved,
  and asks for `closed`. Dialog: "Customers can see the stall, closed. The owner opens it."
- Both menus: the vendors list's row menu (KYC status for the page's rows read from `admin_kyc_queue`,
  since `admin_vendors` does not carry it) and the vendor page's More menu (from `kycSummary`).
- The KYC tab's "Approve without making the stall visible" help text now says "To make it visible later,
  use Make visible in the vendor's More menu." (it used to say "approve again here").
- `lib/actions.ts`'s comment on `kyc_not_approved` no longer says Reinstate asks for `open`.

**Proof** (`scripts/qa/fix2-apps-admin.mjs --only a1,kyc`, next dev on 3065, signed in as the QA admin):
three throwaway stalls created with the admin's JWT, driven through the real menus in Chromium.

| Case                                     | Menu offered                         | Result, read back via service role                            |
| ---------------------------------------- | ------------------------------------ | ------------------------------------------------------------- |
| approved, kept hidden (row menu, 1280)   | Make visible, Suspend (no Reinstate) | `closed`; `vendor_status_changed` audit row, actor = QA admin |
| approved, suspended (row menu, 360)      | Reinstate only                       | `closed`, not `open`; audit row after.status `closed`         |
| unapproved, suspended (row menu, 1280)   | Reinstate                            | `pending_review`; dialog "Back in review. …"                  |
| approved, hidden again (header, 360)     | Make visible, Suspend                | `closed`                                                      |
| approved, suspended again (header, 1280) | Reinstate                            | `closed`                                                      |
| KYC tab Approve dialog (360, 1280)       | —                                    | help text points at Make visible; cancelled, stall unmoved    |

Cleanup verified: 0 `QA Fix2 Apps` stalls, 0 notifications, 0 audit rows left.

## A2 — The KYC wizard saves only what changed

`apps/vendor-pwa/src/components/onboarding/wizard.tsx`: a `savedRef` holds the value the server has for
each step (what the page loaded, then whatever a save sent). Leaving a step calls `saveKycAnswer` only
when `{value, filePath}` differs from it (key-order-insensitive comparison). **Found by the proof and
fixed:** Next.js runs server actions one at a time, and the file previews' signed-URL actions sit ahead
of a save, so a save can take 17 s or more to land on a dev server. The snapshot is therefore recorded
when the save is sent and restored if it fails, so leaving the step again in that window does not send
the same value twice; same rule on the upload path.

**Proof** (`scripts/qa/fix2-apps-vendor.mjs --only a2`, as Uche Suya Spot's owner, KYC
`changes_requested`):

- 8 step tabs, Review and 7 Nexts with nothing changed: `kyc.answer_saved` rows 14 → 14, no
  `updated_at` moved (before the change this wrote a row per step left).
- Address changed, step left, re-entered and left again while the save was queued: 14 → 15, the one row
  for `address`, only that answer moved.
- Left again unchanged: 15 → 15.
- Address put back to its original value and `updated_at` through the service role; KYC status still
  `changes_requested`. The one audit row stays (it records a real save).

## A3 — Seed data that matches reality

**Seed** (`scripts/seed-demo.mjs`): every KYC file answer (stalls: `nin.jpg`, `front.jpg`; riders:
`nin.jpg`, `licence.jpg`, `bike.jpg`) now has `scripts/assets/kyc-placeholder.jpg` uploaded to exactly
the path it records (640×400 JPEG, 29,043 bytes, reading "Placeholder document — No real document was
uploaded…"), and records that real size. `--reset` deletes those objects before the answers cascade
away. The PRNG draw that used to be the random size is kept, so every later seeded choice is unchanged.
Item names follow one rule: no middle dot; a size that is a real fact goes in brackets ("Rice (5kg)",
per bag); a name never repeats its unit; where the unit contradicted the name the unit becomes `piece`
("each"). 49 inventory calls and 7 menu calls changed. The vendor Add item form's placeholder is now
"Rice (5kg)".

**Seed not run.** It has no safe mode: without `--reset` it refuses as soon as demo users exist
(verified, exit 1, "Demo data already present", before any write — which also proves the module and the
asset load); with `--reset` it deletes every demo row on the shared database. The changed code is proven
in isolation by `scripts/qa/fix2-apps-seed-storage.mjs`: it lifts the seed's "storage helpers" section
verbatim and runs it against throwaway paths (upload readable back as 29,043-byte `image/jpeg` in both
buckets, a second upload overwrites, remove works and is idempotent), runs the two PostgREST reads
`reset()` now makes, and runs `--check-seed`, which asserts the seed carries all 56 new names and units,
none of the old, and no item name with a middle dot.

**Live repair**: `scripts/repair-seed-kyc-files-and-item-names.mjs` (dry run by default; `--apply`
writes), run once with `--apply` at 2026-09-16T13:40:29Z, no failures. It touches only demo-owned rows,
only the seed's own file names under the seed's own path shape, never overwrites an object
(`x-upsert: false`, existence checked first), edits no answer row, and renames a catalogue row only
while it still has the seeded name and unit. A second dry run (after the merge) reports all 49 files
present and all 56 names done.

The contract named Uche Suya Spot and Ikenna Gas & Household. Measured first: **every** seeded file
answer pointed at a missing object (22 stall, 27 rider, 0 existing), so all were repaired the same way.

KYC placeholders uploaded (49):

| Bucket     | Owner                                                                                                                                                                                                                                            | Paths                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| vendor-kyc | Mama Ngozi Kitchen `e4aeac0d-0652-…`                                                                                                                                                                                                             | `…/owner_id_document/nin.jpg`, `…/shop_photo/front.jpg`                                                |
| vendor-kyc | Iya Basira Amala `b476abd3-aea2-…`                                                                                                                                                                                                               | same two                                                                                               |
| vendor-kyc | Chef Obinna's Grill `cf720102-9585-…`                                                                                                                                                                                                            | same two                                                                                               |
| vendor-kyc | Nkechi's Pot `e0b035f1-62b8-…`                                                                                                                                                                                                                   | same two                                                                                               |
| vendor-kyc | Mama Chika's Store `f7e07ea6-6331-…`                                                                                                                                                                                                             | same two                                                                                               |
| vendor-kyc | Eke Market Fresh `31667ff9-495e-…`                                                                                                                                                                                                               | same two                                                                                               |
| vendor-kyc | Oyeagu Provisions `6bc370a3-d363-…`                                                                                                                                                                                                              | same two                                                                                               |
| vendor-kyc | Chidera Pharmacy `6519524e-93b5-…`                                                                                                                                                                                                               | same two                                                                                               |
| vendor-kyc | Ozzuh HealthPlus `eb5a91f6-24d4-…`                                                                                                                                                                                                               | same two                                                                                               |
| vendor-kyc | **Ikenna Gas & Household** `9020b0c7-159a-…`                                                                                                                                                                                                     | same two                                                                                               |
| vendor-kyc | **Uche Suya Spot** `50b73b8a-4ee1-…`                                                                                                                                                                                                             | same two                                                                                               |
| runner-kyc | Emeka Ude `1e44a584-…`, Chukwudi Okoro `2efe2d4a-…`, Ifeanyi Eze `8706be80-…`, Obiora Nwankwo `649fe70c-…`, Kingsley Agu `23b68804-…`, Chisom Mbah `0bc38dd2-…`, Tobe Onwuka `317dcf5c-…`, Nnaemeka Ibe `7c6a7f35-…`, Uchenna Nnaji `68af3d05-…` | each `…/runner_id_document/nin.jpg`, `…/runner_licence/licence.jpg`, `…/runner_vehicle_photo/bike.jpg` |

(Nkwo Farm Produce has KYC `not_started` and no file answers.) The full path of every row is in the
apply log format the script prints; rerun the dry run to list them.

Catalogue rows renamed (56; unit changed only where noted):

| Stall                  | Row id (prefix) | Was                              | Now                                 |
| ---------------------- | --------------- | -------------------------------- | ----------------------------------- |
| Mama Chika's Store     | `7fdc79d4`      | Garri · 1 paint                  | Garri                               |
|                        | `51c95ebf`      | Palm oil · 1 bottle              | Palm oil                            |
|                        | `957d52a7`      | Fresh tomatoes · basket          | Fresh tomatoes                      |
|                        | `1eeaed15`      | Rice · 5kg bag                   | Rice (5kg)                          |
|                        | `f34f5ec5`      | Yam · tuber                      | Yam                                 |
|                        | `441f6873`      | Beans · custard                  | Beans                               |
|                        | `aa2bcb77`      | Onions · bag                     | Onions                              |
|                        | `c37a068d`      | Crayfish · cup                   | Crayfish                            |
| Eke Market Fresh       | `2fc5f828`      | Ugu leaves · bunch               | Ugu leaves                          |
|                        | `c922a472`      | Okro · bunch                     | Okro                                |
|                        | `72f6a180`      | Pepper · basket                  | Pepper                              |
|                        | `58d5ec79`      | Plantain · bunch                 | Plantain                            |
|                        | `ec3a1337`      | Egusi · cup                      | Egusi                               |
|                        | `7b39747e`      | Stockfish · piece                | Stockfish                           |
|                        | `6074accc`      | Dry fish · piece                 | Dry fish                            |
|                        | `05ae1fc4`      | Vegetable oil · 1L               | Vegetable oil                       |
| Oyeagu Provisions      | `1675fc3e`      | Indomie · carton (crate)         | Indomie (carton of 40) (piece)      |
|                        | `2e1e7c5b`      | Peak milk · tin                  | Peak milk                           |
|                        | `231d769e`      | Milo · 400g tin                  | Milo (400g)                         |
|                        | `b0683e52`      | Sugar · 1kg                      | Sugar (1kg)                         |
|                        | `4509883f`      | Semovita · 1kg                   | Semovita (1kg)                      |
|                        | `f37d0845`      | Bread · loaf                     | Loaf of bread                       |
|                        | `fbadc869`      | Eggs · crate                     | Eggs                                |
|                        | `8afb1361`      | Detergent · 1kg                  | Detergent (1kg)                     |
| Nkwo Farm Produce      | `9d363200`      | Cassava · basket                 | Cassava                             |
|                        | `d759caf5`      | Cocoyam · tuber                  | Cocoyam                             |
|                        | `4b4b2016`      | Sweet potato · bag               | Sweet potato                        |
|                        | `50bebb02`      | Fresh corn · 6 pcs               | Fresh corn (6 cobs)                 |
|                        | `467d8670`      | Groundnut · cup                  | Groundnut                           |
|                        | `5ca2d9e0`      | Palm fruit · basket              | Palm fruit                          |
|                        | `c4ebec4d`      | Bitter leaf · bunch              | Bitter leaf                         |
| Chidera Pharmacy       | `b063021d`      | Paracetamol 500mg · pack         | Paracetamol 500mg                   |
|                        | `38e79988`      | Amoxicillin 500mg · pack         | Amoxicillin 500mg                   |
|                        | `95b4e878`      | Vitamin C · 100 tabs             | Vitamin C (100 tablets)             |
|                        | `be080209`      | ORS sachets · 5 pack             | ORS (5 sachets)                     |
|                        | `33c1e55d`      | Glucose strips · 50              | Glucose test strips (50)            |
|                        | `4591279c`      | Hand sanitizer · 250ml           | Hand sanitizer (250ml)              |
|                        | `160ffe72`      | Face masks · 50 pack             | Face masks (50)                     |
| Ozzuh HealthPlus       | `7d178ca6`      | Ibuprofen 400mg · pack           | Ibuprofen 400mg                     |
|                        | `4086f8d1`      | Cough syrup · bottle             | Cough syrup                         |
|                        | `c40de881`      | Multivitamin · 30 tabs           | Multivitamin (30 tablets)           |
|                        | `2ebf9258`      | Plaster · roll                   | Plaster                             |
|                        | `7f67af7a`      | Antiseptic · 500ml               | Antiseptic (500ml)                  |
| Ikenna Gas & Household | `6ad9fe74`      | Cooking gas · 12.5kg refill (kg) | Cooking gas refill (12.5kg) (piece) |
|                        | `6e169540`      | Kerosene · 4L (litre)            | Kerosene (4L) (piece)               |
|                        | `5108f022`      | Candles · pack                   | Candles                             |
|                        | `952b388c`      | Matches · roll                   | Matches                             |
|                        | `37186eb0`      | Mosquito coil · pack             | Mosquito coil                       |
|                        | `ac395bda`      | Bucket · 20L                     | Bucket (20L)                        |
| Mama Ngozi Kitchen     | `9728defc` menu | Zobo · 1L                        | Zobo (1L)                           |
| Iya Basira Amala       | `23f7e1fe` menu | Fanta · 50cl                     | Fanta (50cl)                        |
|                        | `1f142898` menu | Pure water · bag                 | Pure water (bag)                    |
| Nkechi's Pot           | `46eab465` menu | Palm wine · 1L                   | Palm wine (1L)                      |
| Uche Suya Spot         | `596d8ad9` menu | Kilishi · 100g                   | Kilishi (100g)                      |
|                        | `e29ae13b` menu | Masa · 6 pcs                     | Masa (6 pieces)                     |
|                        | `b8945782` menu | Coke · 50cl                      | Coke (50cl)                         |

Why the three unit changes: ₦7,500 buys a carton, not a crate; ₦14,500 is one 12.5 kg refill, and "per
kg" invited a customer to multiply it by twelve; ₦6,000 is a 4-litre can, not a litre. Why the seven menu
rows, which have no unit column: they carried the same middle dot, and the stall card's "known for" line
joins names with that dot (customer-build finding 16). Nothing in the repo matches on any of these names
(grepped every app, script, test and function). Order lines keep the names they were placed with.

**After**: 0 answers point at a missing object (22/22 stall, 27/27 rider); 0 item names contain a middle
dot (55 inventory, 35 menu).

**Proofs in the apps**: admin KYC tab for Uche Suya Spot, `nin.jpg` opens from its signed URL as HTTP
200 `image/jpeg` (was "Object not found"); vendor wizard draws both seeded files inline as the 640×400
placeholder at 360 and 1280 (was "We could not show this file"); Oyeagu's stock list and the customer
stall page read "Indomie (carton of 40)" / "each"; the "known for" line reads "Detergent (1kg) · Eggs ·
Indomie (carton of 40)" (three things, was six).

## A4 — The admin vendors list fits 1280px

The cause was the layout, not the table: `SidebarInset` is a flex item beside the sidebar and never
shrank below its content, so a table wider than the content column widened the page instead of
scrolling inside the Table block's own `overflow-x-auto` container. `min-w-0` on the inset
(`apps/admin-web/src/app/(admin)/layout.tsx`; the shadcn block itself is unchanged) fixes that for every
admin page. On `/vendors` the columns also fit: the Table block's own `px-2` between columns (the
DataTable default `px-3` made the table 982px in a 966px column), first column keeps its outer `pl-3`;
shop and owner names truncate with a title instead of widening the table.

**Proof** (`fix2-apps-admin.mjs --only a4`): at 1280 `documentElement.scrollWidth` 1280 (was 1288 with
today's rows, 1357 when Lifecycle's long test stall was listed), table container 966/966, no live name
cut off; natural table width 930 in 966. At 360 `scrollWidth` 360, the table scrolls in its card.
Merge note: the `min-w-0` affects every admin page, only by stopping page-level sideways scroll.

## A5 — The vendor lapse banner at 360

`apps/vendor-pwa/src/components/ahia/lapse-banner.tsx`: column below `sm` with Renew under the text,
lined up with it; row from `sm` as before. **Proof** (as Nkechi's Pot, lapsed): at 360 the text column is
264px (was ~110px, eleven lines), button top 191 under text bottom 179, left edges equal; at 1280 side by
side, banner 92px tall; no sideways scroll either way.

## A6 — A featured stall never outranks a nearer one

`apps/customer-pwa/src/lib/catalogue/ranking.ts`: `rankStalls` sorts by distance band, then featured,
and otherwise keeps the query's nearest-first, best-rated order (stable sort). Home was the only place
that hoisted `is_featured` (grepped the app and the database: `vendors_ranked_for_user` does not use it;
search, category and stall lists were already nearest-first); it now calls `rankStalls`.

**The band: under 500 m, 500 m–1.5 km, 1.5–3 km, 3–5 km, 5–8 km, beyond; unknown distance last.** Why:
it is the band dispatch already uses for riders under ADR-004 (`width_bucket(distance_meters,
array[500,1500,3000,5000,8000])` in `find_dispatch_candidates` and the admin money views), so "nearer"
means one thing on both sides of the platform; and inside a band a customer cannot tell two stalls apart
by how long the food takes — the app's own `etaRange` rides at 20 km/h with a 3-minute floor, so the ride
differs by nothing under 500 m, by at most 2 minutes from 500 m to 1.5 km and at most 4 from 1.5 to 3 km,
against 8–15 minutes of preparation. The bands widen outward because the ride does. With no known village
every stall is in the one unknown band, no stall is known to be nearer, and featured still goes first.

**Proof** (`scripts/qa/fix2-apps-customer.mjs`): part A transpiles the app's `ranking.ts` — band edges
exact; 2,000 random stall sets with no featured stall before a stall in a nearer band and query order kept
within ties. The Mgbuke list now reads Mama Chika's (150 m, F), Obinna's (1.2 km, F), Oyeagu, Chidera,
Iya Basira, Mama Ngozi (2.2 km, F), Eke Market Fresh (1.9 km); before, Mama Ngozi was third, above three
stalls a kilometre nearer. Part B, as Okezie Okonkwo (Mgbuke), next dev on 3067: the Open now grid at 360
and 1280 equals `rankStalls(customer_vendors read with his own JWT)`.

## A7 — A no-rider order says the money is back

`apps/customer-pwa/src/lib/order-display.ts`: the `no_rider` blurb is "No rider could be found, so this
order was cancelled."; the timeline entry "No rider could be found / The order was cancelled";
`noRiderMoney` reads the refund from the order's own completed `refund` wallet rows (`refunded_kobo` on
`customer_order_detail`): at least the total → "Everything you paid, ₦N, is back in your Errand wallet.";
less → "₦N is back in your Errand wallet."; none on a paid order (wallet spend, or a card intent
captured/settled) → "What you paid is not back in your Errand wallet yet. Message support about this
order." with a support link; none and nothing paid → "Nothing was taken for it." The orders list says
"Refunded in full" for a no-rider order whose refund covers the total. Found in the screenshots and
fixed: the page still quoted dispatch's internal `cancel_reason` ("No runner accepted within radius
expansion") under the heading; it no longer does on a no-rider order.

**What was verified.** Refunds' R1 is applied and deployed on the shared database (their `de294af`,
`3a50334`; `fix2/refunds` is not on `main` yet), so this was verified on real orders rather than only
against the contract:

- **E14738** (Okezie Okonkwo), the order Refunds' R1 proof sent through the deployed `dispatch-order`
  with no rider online: one refund row of 1,220,035 kobo keyed `refund:<order>:no_runner`, 1,220,035 of
  1,220,035; the page at 360 and 1280 says no rider could be found and "Everything you paid, ₦12,200, is
  back in your Errand wallet."; the list says "No rider found · Refunded in full".
- **E14030** (Nneka Okeke), one of the three backfilled orders (the seed had already refunded all three
  in full; R1's backfill refunded 0 more): 1,300,000 of 1,300,000, same wording.
- The "owed" and "none" branches have no live order; they are proven only in part A against the app's
  own transpiled module. Live count of `failed_no_runner` orders: 4 (the three old ones and E14738).

## Gates

| Gate                                                                   | Result (after merging `main`)                                                                 |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `pnpm --filter admin-web typecheck`                                    | `tsc --noEmit`, exit 0                                                                        |
| `pnpm --filter vendor-pwa typecheck`                                   | `tsc --noEmit`, exit 0                                                                        |
| `pnpm --filter customer-pwa exec tsc --noEmit -p tsconfig.json`        | exit 0                                                                                        |
| `node scripts/qa/fix2-apps-seed-storage.mjs`                           | ALL CHECKS PASSED                                                                             |
| `node scripts/repair-seed-kyc-files-and-item-names.mjs --check-seed`   | PASS, all 56 new names and units, none of the old, no middle dot                              |
| `node scripts/repair-seed-kyc-files-and-item-names.mjs` (dry run)      | 49 present, 56 done, no failures (exit 0)                                                     |
| `node scripts/seed-demo.mjs` (no flag)                                 | "Demo data already present…", exit 1, before any write                                        |
| `node scripts/qa/fix2-apps-customer.mjs --base http://localhost:3067`  | ALL CHECKS PASSED (49 checks: part A, A6, A7 ×2 orders, A3 stall page)                        |
| `node scripts/qa/fix2-apps-admin.mjs` (a4, a1) and `--only kyc`        | ALL CHECKS PASSED (on the branch before the merge; the merge touched no admin or vendor file) |
| `node scripts/qa/fix2-apps-vendor.mjs` (a5, a2, a3) and `--only names` | ALL CHECKS PASSED (`names` after the merge)                                                   |

No migration, so the settlement, loop, care-check and migration-guard gates are the database agents'.

## Screenshots — `docs/fix-second-build/reports/apps/` (37)

Admin: `admin-vendors-{360,1280}`; A1 `admin-a1-row-make-visible-{menu,dialog}-1280`,
`admin-a1-row-reinstate-{menu,dialog}-360`, `admin-a1-row-reinstate-unapproved-{menu,dialog}-1280`,
`admin-a1-header-make-visible-{menu,dialog,after}-360`, `admin-a1-header-reinstate-{menu,dialog,after}-1280`;
`admin-kyc-approve-keep-hidden-{360,1280}`; A3 `admin-kyc-uche-files-{360,1280}`,
`admin-kyc-uche-file-opened-{360,1280}`.
Vendor: `vendor-lapse-banner-{360,1280}`, `vendor-kyc-seeded-file-{360,1280}`,
`vendor-inventory-names-{360,1280}`, `vendor-inventory-add-placeholder-{360,1280}`.
Customer: `customer-home-ranking-{360,1280}`, `customer-no-rider-E14738-{360,1280}`,
`customer-no-rider-E14030-{360,1280}`, `customer-orders-no-rider-row-{360,1280}`,
`customer-stall-item-names-{360,1280}`.
Every one was looked at; every page measured `scrollWidth <= width`, no page or console errors.

## Left on the shared database by proofs

- A2: one `kyc.answer_saved` row on Uche Suya Spot (the real save the proof made; the answer itself was
  put back to its original value and `updated_at`). The first, pre-fix run also left one.
- A1/kyc: throwaway stalls and their audit and notification rows deleted (0 left); the
  `+23480100009x` phone numbers are free again.
- Customer sessions were minted from admin-generated magic links for existing QA emails; no customer's
  password was changed.

## Findings (`04-FINDINGS.md`, under Apps)

1. A1 narrows the contract: Reinstate on an unapproved stall goes to `pending_review`, not `closed`.
2. 131 seeded proof-of-delivery paths point at objects that do not exist (same defect as A3, on orders).
3. Server actions run one at a time, so a KYC save waits behind the file previews' signed-URL actions.
4. The admin vendor page's breadcrumb wraps to three lines at 360.
5. Customer-build finding 16 (the "known for" line) is closed by A3.

## Not done

Nothing in A1–A7. Two things are proven another way and say so above: the seed itself was not run (no
safe mode; its changed code is proven in isolation and the live repair shows the same result), and A7's
"owed" and "none" branches have no live order to show them on.
