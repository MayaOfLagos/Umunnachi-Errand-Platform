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
// `customer_vendors` and `customer_catalogue_items` land in `@errand/db-types`
// the moment `20260912000002` is pushed and `pnpm db:types` runs. These two
// interfaces are the stand-in until then, and they are the view's column list
// verbatim — same names, same nullability. When the generated types catch up,
// replace each with
//   Database['public']['Views']['customer_vendors']['Row']
// and delete nothing else: everything downstream speaks the domain types below.

export interface CustomerVendorRow {
  id: string;
  slug: string;
  name: string;
  display_name: string;
  tagline: string | null;
  category: VendorCategory;
  status: VendorStatus;
  is_open: boolean;
  is_verified: boolean;
  is_featured: boolean;
  rating_avg: number;
  ratings_count: number;
  min_order_kobo: number;
  opens_at: string | null;
  closes_at: string | null;
  logo_url: string | null;
  logo_path: string | null;
  cover_url: string | null;
  market_id: string | null;
  market_name: string | null;
  village_id: string | null;
  village_name: string | null;
  lat: number | null;
  lng: number | null;
  distance_meters: number | null;
  items_count: number;
  tags: string[];
}

export interface CustomerCatalogueItemRow {
  kind: 'menu' | 'inventory';
  id: string;
  vendor_id: string;
  vendor_name: string;
  vendor_slug: string;
  vendor_category: VendorCategory;
  vendor_is_open: boolean;
  name: string;
  description: string | null;
  section: string;
  unit: InventoryUnit | null;
  price_kobo: number;
  is_available: boolean;
  stock_qty: number | null;
  is_out_of_stock: boolean;
  can_order: boolean;
  image_url: string | null;
  image_path: string | null;
  is_popular: boolean;
  is_spicy: boolean;
  is_new: boolean;
  display_order: number;
}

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
  /** Declared hours, `HH:MM:SS` in Africa/Lagos, or null if the vendor never set them. */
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
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    displayName: row.display_name || row.name,
    tagline: row.tagline,
    category: row.category,
    status: row.status,
    isOpen: row.is_open,
    isVerified: row.is_verified,
    isFeatured: row.is_featured,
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
    kind: row.kind,
    id: row.id,
    vendorId: row.vendor_id,
    vendorName: row.vendor_name,
    vendorSlug: row.vendor_slug,
    vendorCategory: row.vendor_category,
    vendorIsOpen: row.vendor_is_open,
    name: row.name,
    description: row.description,
    section: row.section,
    unit: row.unit,
    priceKobo: row.price_kobo,
    isAvailable: row.is_available,
    stockQty: row.stock_qty,
    isOutOfStock: row.is_out_of_stock,
    canOrder: row.can_order,
    imageUrl: row.image_url,
    isPopular: row.is_popular,
    isSpicy: row.is_spicy,
    isNew: row.is_new,
    displayOrder: row.display_order ?? 0,
  };
}
