/**
 * The shop, as the customer app sees it.
 *
 * Two shapes only: a stall (`CatalogueVendor`) and a thing you can buy
 * (`CatalogueItem`). Both come off the views in `20260912000002` —
 * `customer_vendors` and `customer_catalogue_items` — which already did the
 * joining, the distance and the "may this go in a cart?" arithmetic, so
 * nothing here recomputes any of it.
 *
 * `categories.ts`, `vendors.ts` and `menu.ts` used to live beside this file.
 * They are gone; if you are looking for a `bgGradient` or an `emoji`, it was a
 * fixture field and its replacement is in `presentation.ts`, derived from the
 * vendor's real category or the item's real section.
 */
import type { Database } from '@errand/db-types';

export type VendorCategory = Database['public']['Enums']['vendor_category'];
export type VendorStatus = Database['public']['Enums']['vendor_status'];
export type InventoryUnit = Database['public']['Enums']['inventory_unit'];

// ---------------------------------------------------------------------------
// Raw view rows
// ---------------------------------------------------------------------------
//
// Straight off the generated types, now that `20260912000002` is applied and
// `pnpm db:types` has run. Postgres cannot prove a view column is NOT NULL, so
// every field here is nullable even though almost none of them ever are — the
// mappers below are where that gets resolved, once, instead of at 40 call sites.

export type CustomerVendorRow = Database['public']['Views']['customer_vendors']['Row'];
export type CustomerCatalogueItemRow =
  Database['public']['Views']['customer_catalogue_items']['Row'];

// ---------------------------------------------------------------------------
// Domain shapes
// ---------------------------------------------------------------------------

export interface CatalogueVendor {
  id: string;
  slug: string;
  /** The registered name. Use `displayName` in the UI. */
  name: string;
  /** What the vendor calls the stall today. Falls back to `name`. */
  displayName: string;
  tagline: string | null;
  category: VendorCategory;
  status: VendorStatus;
  /**
   * `status === 'open'` and nothing else — the switch the vendor flips in their
   * own app, audited in `vendor_attendance_events`. Opening hours are shown as
   * information; they never override this. One rule, one place.
   */
  isOpen: boolean;
  isVerified: boolean;
  isFeatured: boolean;
  rating: number;
  ratingsCount: number;
  minOrderKobo: number;
  /** Declared hours, `HH:MM:SS` in the platform timezone (`hours.timezone`), or null if the vendor never set them. */
  opensAt: string | null;
  closesAt: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
  marketName: string | null;
  villageName: string | null;
  /** Metres from the customer's village centre; null when we do not know where they live. */
  distanceMeters: number | null;
  itemsCount: number;
  /** Up to three things this stall is known for — real item names, most popular first. */
  tags: string[];
}

export interface CatalogueItem {
  /** `menu` is a kitchen's dish, `inventory` is a shop's shelf item with a stock count. */
  kind: 'menu' | 'inventory';
  id: string;
  vendorId: string;
  vendorName: string;
  vendorSlug: string;
  vendorCategory: VendorCategory;
  vendorIsOpen: boolean;
  name: string;
  description: string | null;
  /** Menu section (`main`, `drink`, …) or shelf tag (`produce`, `analgesics`, …). */
  section: string;
  /** Local selling unit — paint, custard, tuber, basket. Null for a menu dish. */
  unit: InventoryUnit | null;
  priceKobo: number;
  isAvailable: boolean;
  stockQty: number | null;
  isOutOfStock: boolean;
  /** The single answer to "may this go in a cart?". Open stall, available, in stock. */
  canOrder: boolean;
  imageUrl: string | null;
  isPopular: boolean;
  isSpicy: boolean;
  isNew: boolean;
  displayOrder: number;
}

/** A browsable category tile on the home page. Counts are live. */
export interface CatalogueCategory {
  /** `vendor_category` value, or `errand` for the custom-errand tile. */
  slug: VendorCategory | 'errand';
  title: string;
  tagline: string;
  /** How many stalls a customer would find behind this tile right now. */
  vendorCount: number;
}

export function toCatalogueVendor(row: CustomerVendorRow): CatalogueVendor {
  const name = row.name ?? 'Unnamed stall';
  return {
    id: row.id ?? '',
    slug: row.slug ?? '',
    name,
    displayName: row.display_name || name,
    tagline: row.tagline,
    category: row.category ?? 'other',
    status: row.status ?? 'closed',
    isOpen: row.is_open ?? false,
    isVerified: row.is_verified ?? false,
    isFeatured: row.is_featured ?? false,
    rating: Number(row.rating_avg ?? 0),
    ratingsCount: row.ratings_count ?? 0,
    minOrderKobo: row.min_order_kobo ?? 0,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    logoUrl: row.logo_url,
    coverUrl: row.cover_url,
    marketName: row.market_name,
    villageName: row.village_name,
    distanceMeters: row.distance_meters,
    itemsCount: row.items_count ?? 0,
    tags: row.tags ?? [],
  };
}

export function toCatalogueItem(row: CustomerCatalogueItemRow): CatalogueItem {
  return {
    kind: row.kind === 'inventory' ? 'inventory' : 'menu',
    id: row.id ?? '',
    vendorId: row.vendor_id ?? '',
    vendorName: row.vendor_name ?? '',
    vendorSlug: row.vendor_slug ?? '',
    vendorCategory: row.vendor_category ?? 'other',
    vendorIsOpen: row.vendor_is_open ?? false,
    name: row.name ?? '',
    description: row.description,
    section: row.section ?? 'other',
    unit: row.unit,
    priceKobo: row.price_kobo ?? 0,
    isAvailable: row.is_available ?? false,
    stockQty: row.stock_qty,
    // The safe default is "no": an item we cannot read properly is an item we
    // must not let into a cart.
    isOutOfStock: row.is_out_of_stock ?? false,
    canOrder: row.can_order ?? false,
    imageUrl: row.image_url,
    isPopular: row.is_popular ?? false,
    isSpicy: row.is_spicy ?? false,
    isNew: row.is_new ?? false,
    displayOrder: row.display_order ?? 0,
  };
}
