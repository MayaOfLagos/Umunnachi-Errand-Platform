/**
 * Every read the shop makes. Server components only.
 *
 * Each reader is wrapped in React `cache()`, matching the convention in
 * `@errand/api-client/server`: the home page asks for the vendor list, the
 * category strip asks for it again to count stalls, and the market-day strip
 * asks a third time — one request, one query. The cache lives for a single
 * request, so there is nothing to invalidate and nothing can go stale. There is
 * deliberately no data cache on top of that: a stall that just closed, an item
 * that just sold out, and a price the vendor just changed all have to be true
 * the moment the page renders, and a catalogue this size does not need the help.
 */
import { cache } from 'react';
import { createServerClient } from '@errand/api-client/server';
import { CATEGORY_FLAG, CATEGORY_META, type CategorySlug } from './presentation';
import {
  toCatalogueItem,
  toCatalogueVendor,
  type CatalogueCategory,
  type CatalogueItem,
  type CatalogueVendor,
  type CustomerCatalogueItemRow,
  type CustomerVendorRow,
  type VendorCategory,
} from './types';

type ServerClient = Awaited<ReturnType<typeof createServerClient>>;

type PostgrestError = { message: string; code?: string } | null;
type Result<Row> = { data: Row[] | null; error: PostgrestError };

/** Just the operators the catalogue actually uses. */
interface Query<Row> extends PromiseLike<Result<Row>> {
  eq(column: string, value: string | number | boolean): Query<Row>;
  in(column: string, values: readonly (string | number)[]): Query<Row>;
  or(filters: string): Query<Row>;
  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }): Query<Row>;
  limit(count: number): Query<Row>;
}

type CatalogueView = 'customer_vendors' | 'customer_catalogue_items';

/**
 * `customer_vendors` and `customer_catalogue_items` reach `@errand/db-types`
 * when `20260912000002` is pushed and `pnpm db:types` runs. Until then the
 * generated `Database` does not know their names, so `sb.from()` cannot be
 * called against them without this one cast. The row types are hand-written in
 * `types.ts` and match the views column for column; when the generated types
 * land, this function becomes `sb.from(view)` and the cast goes.
 */
function view<Row>(sb: ServerClient, name: CatalogueView) {
  const untyped = sb as unknown as {
    from(relation: string): { select(columns: string): Query<Row> };
  };
  return untyped.from(name).select('*');
}

/**
 * PostgREST's `or=` is a comma-and-parenthesis grammar and `ilike` treats `%`
 * and `_` as wildcards, so a search box is a small injection surface. Anything
 * that is not a letter, a digit, a space or one of the few punctuation marks
 * that show up in real item names becomes a space.
 */
function sanitiseTerm(raw: string): string {
  return raw
    .normalize('NFC')
    // `·` earns its place: the shops separate a name from its size with it
    // ("Zobo · 1L", "Garri · 1 paint") and it means nothing to PostgREST.
    .replace(/[^\p{L}\p{N} '+&·-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

function describe(where: string, error: NonNullable<PostgrestError>): string {
  return `[catalogue] ${where} failed: ${error.message}${error.code ? ` (${error.code})` : ''}`;
}

/**
 * A failed catalogue read is not an empty catalogue.
 *
 * If this swallowed the error, a customer whose request hit a broken view or a
 * revoked grant would be told "Everywhere is shut" — the town closed, rather
 * than the shop broken — and nobody would ever see a stack trace. So the hard
 * reads throw, and `(customer)/error.tsx` says something true.
 */
function fail(where: string, error: PostgrestError): void {
  if (!error) return;
  const message = describe(where, error);
  console.error(message);
  throw new Error(message);
}

/** For reads the page can do without: settings have defaults, the market day is decoration. */
function warn(where: string, error: PostgrestError): void {
  if (!error) return;
  console.warn(describe(where, error));
}

// ---------------------------------------------------------------------------
// Stalls
// ---------------------------------------------------------------------------

/**
 * Every stall a customer may browse: open ones and ones that shut for today.
 * Nearest first, then best rated — `distance_meters` is null only when we do
 * not know which village the customer lives in, and those sort last rather
 * than first.
 */
export const getVendors = cache(async function getVendors(): Promise<CatalogueVendor[]> {
  const sb = await createServerClient();
  const { data, error } = await view<CustomerVendorRow>(sb, 'customer_vendors')
    .order('distance_meters', { ascending: true, nullsFirst: false })
    .order('rating_avg', { ascending: false });
  fail('getVendors', error);
  return (data ?? []).map(toCatalogueVendor);
});

/** Open stalls only, nearest first. What "near you" means on the home page. */
export const getOpenVendors = cache(async function getOpenVendors(): Promise<CatalogueVendor[]> {
  return (await getVendors()).filter((v) => v.isOpen);
});

/**
 * The stall behind `/vendor/<id>`. Accepts the uuid or the slug, because a
 * pasted link and an internal href should both land somewhere.
 */
export const getVendor = cache(async function getVendor(
  idOrSlug: string,
): Promise<CatalogueVendor | null> {
  const all = await getVendors();
  return all.find((v) => v.id === idOrSlug || v.slug === idOrSlug) ?? null;
});

export const getVendorsByCategory = cache(async function getVendorsByCategory(
  category: VendorCategory,
): Promise<CatalogueVendor[]> {
  return (await getVendors()).filter((v) => v.category === category);
});

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

/** A stall's whole menu or shelf, in the order the vendor arranged it. */
export const getVendorItems = cache(async function getVendorItems(
  vendorId: string,
): Promise<CatalogueItem[]> {
  const sb = await createServerClient();
  const { data, error } = await view<CustomerCatalogueItemRow>(sb, 'customer_catalogue_items')
    .eq('vendor_id', vendorId)
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });
  fail('getVendorItems', error);
  return (data ?? []).map(toCatalogueItem);
});

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export interface SearchResults {
  term: string;
  vendors: CatalogueVendor[];
  items: CatalogueItem[];
}

/**
 * Search covers both halves of the shop: the stall you half-remember the name
 * of, and the thing you want to eat. An item match also surfaces its stall, so
 * "suya" finds the two grills even though neither is called Suya.
 */
export const searchCatalogue = cache(async function searchCatalogue(
  rawTerm: string,
): Promise<SearchResults> {
  const term = sanitiseTerm(rawTerm);
  const vendors = await getVendors();
  if (!term) return { term, vendors: [], items: [] };

  const needle = term.toLowerCase();
  const sb = await createServerClient();
  const { data, error } = await view<CustomerCatalogueItemRow>(sb, 'customer_catalogue_items')
    .or(`name.ilike.%${term}%,description.ilike.%${term}%,section.ilike.%${term}%`)
    .order('can_order', { ascending: false })
    .order('is_popular', { ascending: false })
    .order('name', { ascending: true })
    .limit(60);
  fail('searchCatalogue', error);
  const items = (data ?? []).map(toCatalogueItem);

  const matchedVendorIds = new Set(items.map((i) => i.vendorId));
  const matched = vendors.filter(
    (v) =>
      v.name.toLowerCase().includes(needle) ||
      v.displayName.toLowerCase().includes(needle) ||
      (v.tagline ?? '').toLowerCase().includes(needle) ||
      v.tags.some((t) => t.toLowerCase().includes(needle)) ||
      (v.marketName ?? '').toLowerCase().includes(needle) ||
      matchedVendorIds.has(v.id),
  );

  return { term, vendors: matched, items };
});

// ---------------------------------------------------------------------------
// Platform settings and the market week
// ---------------------------------------------------------------------------

/**
 * The `is_public` half of `admin_settings`, as ops set it. Ops turn a category
 * on or off here; nothing in this app hardcodes which categories exist.
 */
export const getPublicSettings = cache(async function getPublicSettings(): Promise<
  Record<string, unknown>
> {
  const sb = await createServerClient();
  const { data, error } = await sb.from('admin_settings_public').select('key, value');
  warn('getPublicSettings', error);
  const out: Record<string, unknown> = {};
  for (const row of data ?? []) if (row.key) out[row.key] = row.value;
  return out;
});

/** True unless ops explicitly switched the flag off. A missing flag is "on". */
export function featureOn(settings: Record<string, unknown>, key: string): boolean {
  return settings[key] !== false;
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

const CATEGORY_ORDER: readonly CategorySlug[] = ['food', 'groceries', 'pharmacy', 'other', 'errand'];

/**
 * The tiles on the home page, built from the `vendor_category` enum and live
 * stall counts rather than from a list somebody typed.
 *
 * Two rules decide what shows: ops have to have the category switched on in
 * `admin_settings` (`features.pharmacy_category`, `features.fuel_category`,
 * `features.custom_errands` — all already there, all already public), and there
 * has to be at least one stall behind it. The fixture shipped Fuel and Parcels
 * tiles that led to an empty page, which is exactly what those two flags were
 * set to `false` to prevent.
 */
export const getCategories = cache(async function getCategories(): Promise<CatalogueCategory[]> {
  const [vendors, settings] = await Promise.all([getVendors(), getPublicSettings()]);

  const counts = new Map<string, number>();
  for (const v of vendors) counts.set(v.category, (counts.get(v.category) ?? 0) + 1);

  return CATEGORY_ORDER.filter((slug) => {
    const flag = CATEGORY_FLAG[slug];
    if (flag && !featureOn(settings, flag)) return false;
    return slug === 'errand' || (counts.get(slug) ?? 0) > 0;
  }).map((slug) => ({
    slug,
    title: CATEGORY_META[slug].title,
    tagline: CATEGORY_META[slug].tagline,
    vendorCount: counts.get(slug) ?? 0,
  }));
});

/**
 * Today's Igbo market day — Eke, Orie, Afọ or Nkwọ — from `public.market_day()`,
 * which counts from the epoch in `admin_settings`. The vendor app has a
 * client-side copy of the same arithmetic and its own rule is that when the
 * server disagrees the server wins, so the customer app only ever asks the
 * server.
 */
export const getMarketDay = cache(async function getMarketDay(): Promise<string | null> {
  const sb = await createServerClient();
  const { data, error } = await sb.rpc('market_day', {});
  warn('getMarketDay', error as PostgrestError);
  return typeof data === 'string' ? data : null;
});
