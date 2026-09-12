/**
 * How real catalogue rows are drawn.
 *
 * The fixtures carried their own art direction — every vendor had a hand-picked
 * `bgGradient` and an `emoji`, every dish had both again. Real rows have
 * neither: `vendors.logo_url`, `vendors.cover_url` and `menu_items.image_url`
 * are all still null on the live project, and nothing in the schema was ever
 * going to hold a tailwind class.
 *
 * So the art direction is derived here, from columns that are real:
 *
 *   * the icon comes from the vendor's `category` or the item's `section`,
 *     drawn with lucide — the reference mockups use icons in a gradient well,
 *     and emoji-as-iconography is out (00-BRIEF §8);
 *   * the gradient comes from the category, with one of three shades chosen by
 *     a hash of the row's id, so a shelf of cards has variety and a given card
 *     looks the same on every render and every device;
 *   * a real `logo_url` / `image_url`, when a vendor finally uploads one, wins
 *     over both.
 *
 * Client-safe: no server imports, no database access.
 */
import {
  Bandage,
  Carrot,
  Cookie,
  CupSoda,
  Croissant,
  Droplet,
  Fish,
  Flame,
  HeartPulse,
  IceCreamCone,
  Layers,
  Microscope,
  Package,
  Pill,
  Salad,
  Send,
  ShoppingBasket,
  Soup,
  SprayCan,
  Stethoscope,
  Syringe,
  Utensils,
  WashingMachine,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import type { CatalogueItem, CatalogueVendor, VendorCategory } from './types';

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export type CategorySlug = VendorCategory | 'errand';

interface CategoryMeta {
  title: string;
  tagline: string;
  icon: LucideIcon;
  /** Tailwind `from-… to-…` pair for the icon well and the card hero. */
  gradient: string;
  accent: string;
}

export const CATEGORY_META: Record<CategorySlug, CategoryMeta> = {
  food: {
    title: 'Food',
    tagline: 'Hot meals from local kitchens',
    icon: Utensils,
    gradient: 'from-orange-400 to-orange-600',
    accent: 'bg-orange-50',
  },
  groceries: {
    title: 'Groceries',
    tagline: 'Fresh from Eke, Oyeagu, Afor, Nkwo',
    icon: ShoppingBasket,
    gradient: 'from-emerald-500 to-emerald-700',
    accent: 'bg-emerald-50',
  },
  pharmacy: {
    title: 'Pharmacy',
    tagline: 'OTC, prescriptions and wellness',
    icon: Pill,
    gradient: 'from-red-500 to-rose-600',
    accent: 'bg-red-50',
  },
  other: {
    title: 'Gas & home',
    tagline: 'Refills and household essentials',
    icon: Flame,
    gradient: 'from-blue-500 to-blue-700',
    accent: 'bg-blue-50',
  },
  errand: {
    title: 'Zipu m',
    tagline: 'Send a runner for anything',
    icon: Send,
    gradient: 'from-diaspora-from to-diaspora-to',
    accent: 'bg-purple-50',
  },
};

/**
 * Which `admin_settings` flag, if any, gates a category. Ops switched fuel and
 * parcels off before launch; `other` is the category those stalls actually sit
 * in, so it answers to the fuel flag rather than to a tile that leads nowhere.
 */
export const CATEGORY_FLAG: Partial<Record<CategorySlug, string>> = {
  pharmacy: 'features.pharmacy_category',
  other: 'features.fuel_category',
  errand: 'features.custom_errands',
};

export function categoryTitle(slug: CategorySlug): string {
  return CATEGORY_META[slug].title;
}

// ---------------------------------------------------------------------------
// Gradients
// ---------------------------------------------------------------------------

const CATEGORY_GRADIENTS: Record<VendorCategory, readonly string[]> = {
  food: [
    'from-orange-300 via-orange-400 to-orange-600',
    'from-amber-400 via-orange-500 to-red-600',
    'from-yellow-400 via-orange-400 to-orange-700',
  ],
  groceries: [
    'from-emerald-400 via-emerald-500 to-emerald-700',
    'from-lime-400 via-emerald-500 to-emerald-700',
    'from-emerald-400 via-teal-500 to-emerald-700',
  ],
  pharmacy: [
    'from-red-400 via-rose-500 to-red-700',
    'from-rose-400 via-red-500 to-rose-700',
    'from-pink-400 via-rose-500 to-red-600',
  ],
  other: [
    'from-blue-400 via-blue-500 to-blue-700',
    'from-sky-400 via-blue-500 to-indigo-700',
    'from-cyan-400 via-blue-500 to-blue-700',
  ],
};

/** Small stable hash — same id, same shade, on the server and in the browser. */
function shadeOf(id: string, buckets: number): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % buckets;
}

export function vendorGradient(vendor: Pick<CatalogueVendor, 'id' | 'category'>): string {
  const family = CATEGORY_GRADIENTS[vendor.category] ?? CATEGORY_GRADIENTS.other;
  return family[shadeOf(vendor.id, family.length)] ?? family[0]!;
}

export function itemGradient(item: Pick<CatalogueItem, 'id' | 'vendorCategory'>): string {
  const family = CATEGORY_GRADIENTS[item.vendorCategory] ?? CATEGORY_GRADIENTS.other;
  return family[shadeOf(item.id, family.length)] ?? family[0]!;
}

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------

export function vendorIcon(vendor: Pick<CatalogueVendor, 'category'>): LucideIcon {
  return CATEGORY_META[vendor.category]?.icon ?? Package;
}

/** Menu sections are an enum; shelf tags are free text the vendor typed. */
const SECTION_ICONS: Record<string, LucideIcon> = {
  // menu_section
  starter: Salad,
  main: Utensils,
  side: Soup,
  drink: CupSoda,
  dessert: IceCreamCone,
  combo: Layers,
  // inventory category_tag, as the seeded shops use them
  staples: Wheat,
  produce: Carrot,
  oils: Droplet,
  protein: Fish,
  condiments: Soup,
  packaged: Package,
  bakery: Croissant,
  snacks: Cookie,
  household: WashingMachine,
  hygiene: SprayCan,
  fuel: Flame,
  analgesics: Pill,
  antibiotics: Pill,
  antimalarials: Pill,
  vitamins: HeartPulse,
  'cold-flu': Stethoscope,
  'first-aid': Bandage,
  diagnostics: Microscope,
  chronic: Syringe,
};

export function itemIcon(item: Pick<CatalogueItem, 'kind' | 'section' | 'vendorCategory'>): LucideIcon {
  const bySection = SECTION_ICONS[item.section.toLowerCase()];
  if (bySection) return bySection;
  if (item.kind === 'menu') return Utensils;
  return CATEGORY_META[item.vendorCategory]?.icon ?? Package;
}

/**
 * A heading for a group of items. Menu sections are an enum and get a plural;
 * shelf tags are whatever the vendor typed, so they only get tidied up.
 */
const SECTION_LABELS: Record<string, string> = {
  starter: 'Starters',
  main: 'Mains',
  side: 'Sides',
  drink: 'Drinks',
  dessert: 'Desserts',
  combo: 'Combos',
  other: 'Everything else',
};

export function sectionLabel(section: string): string {
  const key = section.toLowerCase();
  if (SECTION_LABELS[key]) return SECTION_LABELS[key];
  const words = key.replace(/[-_]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Menu sections read best in kitchen order, not alphabetically. */
const SECTION_RANK: Record<string, number> = {
  starter: 0,
  main: 1,
  combo: 2,
  side: 3,
  dessert: 4,
  drink: 5,
};

export function sectionRank(section: string): number {
  return SECTION_RANK[section.toLowerCase()] ?? 50;
}

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------

const UNIT_LABELS: Record<string, string> = {
  piece: 'each',
  paint: 'per paint',
  custard: 'per cup',
  bottle: 'per bottle',
  tuber: 'per tuber',
  basket: 'per basket',
  bag: 'per bag',
  kg: 'per kg',
  gram: 'per g',
  litre: 'per litre',
  pack: 'per pack',
  crate: 'per crate',
  bunch: 'per bunch',
  roll: 'per roll',
  tin: 'per tin',
};

export function unitLabel(unit: string | null): string | null {
  if (!unit) return null;
  return UNIT_LABELS[unit] ?? `per ${unit}`;
}

// ---------------------------------------------------------------------------
// Time on the road
// ---------------------------------------------------------------------------

/** Minutes a stall of this kind takes to have the order ready. */
const PREP_MINUTES: Record<VendorCategory, number> = {
  food: 15,
  groceries: 10,
  pharmacy: 8,
  other: 10,
};

/**
 * A delivery estimate, derived from the real distance on the row.
 *
 * The schema holds no measured ETA — `orders.eta_minutes` is written by the
 * runner app once a rider is en route and cleared on delivery, so there is
 * nothing to average per vendor without a view that reads other customers'
 * orders. Until that exists this is an estimate and is drawn as a range:
 * preparation, plus the distance at roughly 20 km/h, which is what a bike does
 * on these roads. The distance is real; the speed is the assumption.
 *
 * Returns null when we do not know where the customer is, so the card says
 * nothing rather than guessing.
 */
export function etaRange(
  distanceMeters: number | null,
  category: VendorCategory,
): [number, number] | null {
  if (distanceMeters == null || !Number.isFinite(distanceMeters)) return null;
  const prep = PREP_MINUTES[category] ?? 10;
  const ride = Math.max(3, Math.round((distanceMeters / 1000 / 20) * 60));
  const low = prep + ride;
  return [low, low + Math.max(5, Math.round(low * 0.3))];
}

// ---------------------------------------------------------------------------
// Opening hours — information, never a second definition of "open"
// ---------------------------------------------------------------------------

/** `08:00:00` → `8am`, `14:30:00` → `2:30pm`. */
function clock(value: string): string {
  const [h = '0', m = '0'] = value.split(':');
  const hour = Number(h);
  const minute = Number(m);
  const suffix = hour < 12 ? 'am' : 'pm';
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return minute ? `${twelve}:${String(minute).padStart(2, '0')}${suffix}` : `${twelve}${suffix}`;
}

/**
 * The hours the vendor declared, for the info strip. This is never used to
 * decide whether a stall is open — `vendors.status` is, because that is the
 * switch the vendor flips and the one their own app shows them. See
 * 06-FINDINGS: nothing enforces these hours anywhere yet.
 */
export function formatHours(opensAt: string | null, closesAt: string | null): string | null {
  if (!opensAt || !closesAt) return null;
  return `${clock(opensAt)}–${clock(closesAt)}`;
}

// ---------------------------------------------------------------------------
// The four-day market week
// ---------------------------------------------------------------------------

export const MARKET_DAYS = ['Eke', 'Orie', 'Afọ', 'Nkwọ'] as const;
export type MarketDay = (typeof MARKET_DAYS)[number];

/**
 * Which market day a market's name belongs to. The markets around Umunnachi
 * are named for the day they hold — Eke Umunnachi on Eke, Oyeagu on Orie (Oye),
 * Afor Igwe on Afọ, Nkwo on Nkwọ — so a market whose name starts with the day
 * is on today. A market named anything else simply never matches, which is the
 * right answer rather than a wrong badge.
 */
export function marketDayOf(marketName: string | null): MarketDay | null {
  if (!marketName) return null;
  const first = marketName.trim().toLowerCase();
  if (first.startsWith('eke')) return 'Eke';
  if (first.startsWith('oye') || first.startsWith('orie')) return 'Orie';
  if (first.startsWith('afo') || first.startsWith('afọ')) return 'Afọ';
  if (first.startsWith('nkwo') || first.startsWith('nkwọ')) return 'Nkwọ';
  return null;
}

export function isMarketDayToday(marketName: string | null, today: string | null): boolean {
  if (!today) return false;
  return marketDayOf(marketName) === today;
}
