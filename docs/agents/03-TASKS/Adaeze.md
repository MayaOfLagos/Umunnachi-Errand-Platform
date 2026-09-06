# Adaeze — Commerce

Port 3103 · Branch `agent/adaeze` · Worktree `C:\Users\DELL\errand_app-wt\adaeze`

Vendors, their menus and stock, and the category taxonomy. Load `nextjs-developer`, `react-expert`, the Vercel `shadcn` skill.

## You own

`src/app/(admin)/vendors/**` (replace the placeholder list) · `src/app/(admin)/menu/**` · `src/app/(admin)/categories/**` · `src/components/commerce/**` (only for pieces shared across your routes).

## Contract items you own (02-CONTRACT → Commerce)

Views `admin_vendors`, `admin_menu_items`, `admin_categories` · table `categories` · RPCs `admin_set_vendor_status`, `admin_verify_vendor`, `admin_feature_vendor`, `admin_set_vendor_commission`, `admin_upsert_menu_item`, `admin_set_menu_item_availability`, `admin_delete_menu_item`, `admin_upsert_category`, `admin_delete_category`. Add `admin_create_vendor(_payload jsonb)` (owner selected from existing profiles; grants `vendor_owner` role) — write its shape into the contract in your first 30 minutes.

## Deliverables

### `/vendors` — Vendors

`DataTable` on `admin_vendors`: shop (name + verified/featured marks), owner (`UserChip`), category, market · village, rating (stars + count), orders 7d, revenue 7d, status badge. Facets: category, market, village, status, verified. Search name/owner/phone. Header action **New vendor** → `ResponsiveDialog` (name, owner `Combobox` searching profiles by name/phone, category `Select`, market `Select`, village `Select`, location lat/lng inputs with a "use market location" helper, opening/closing times). Row actions: View · View menu · View orders (link to `/orders-all?vendor=<id>`) · Verify/unverify · Feature/unfeature · Set commission (Dialog with number input, blank = platform default, shows the platform default from `admin_settings.pricing.vendor_commission_pct`) · Suspend / Reinstate (destructive confirm with reason).

### `/vendors/[id]` — Vendor detail (`generateMetadata` → vendor name)

Header: name, status/verified/featured badges, category, market · village, actions as above. Tabs: **Overview** (info card: owner, contact, hours, location, commission; KPIs: orders 7d/30d, revenue, rating; small revenue-by-day chart for 30 days using the existing shadcn `chart` kit), **Menu** (items table with availability `Switch` inline, stock from inventory, edit dialog, add item dialog), **Orders** (recent 30 from `admin_orders` filtered by vendor, link to full list), **Ratings** (list of ratings with tags), **Payouts** (from `admin_payouts` filtered by user).

### `/menu` — Menu items (cross-vendor)

`DataTable` on `admin_menu_items`: item (name + photo thumb if any), vendor (link), section, price, availability `Switch` (optimistic, toast on failure and revert), stock, updated. Facets: vendor, section, availability, low stock. Header action **Add item** (same dialog as on the vendor page with a vendor selector first). Row actions: Edit · Toggle availability · Delete (destructive confirm). Bulk: select rows → set available / unavailable.

### `/categories` — Categories

`DataTable` (or `Item` list — your call, justify in the report) on `admin_categories`: name + icon, slug, mapped `vendor_category`, vendors count, enabled `Switch`, sort order with up/down. Header action **New category** → dialog (name, slug auto from name, description, icon picker from a curated lucide list, mapped vendor_category, enabled). Edit dialog, Delete confirm (refuse when vendors are mapped; explain). Note on the page that `features.*_category` flags in Settings still gate visibility until flags move here.

## Order of work

1. Refine contract; requests to Obi. 2. `/vendors` list and detail scaffold on the `vendors` table today; switch to views when they land. 3. Create-vendor and status dialogs. 4. `/menu`, then `/categories`. 5. Merge `main` for Amara's kit and Obi's types. 6. Screens, exercise every action, report.

## Acceptance

Three routes + detail on real data · create vendor works end to end (new owner has the role) · availability toggle optimistic with rollback · category delete refuses when in use · screenshots desktop/mobile/dark for list, detail tabs, each dialog · typecheck/lint green.
