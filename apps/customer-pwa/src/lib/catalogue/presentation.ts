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
 *   * the icon comes from the item's own name first, then its `section`, then
 *     the vendor's `category`, drawn with lucide — emoji-as-iconography is out
 *     (00-BRIEF §8);
 *   * the tint comes from the category (`CATEGORY_META.accent`), so a stage
 *     looks chosen rather than missing;
 *   * a real `logo_url` / `image_url`, when a vendor finally uploads one, wins
 *     over both.
 *
 * Client-safe: no server imports, no database access.
 */
import {
  Apple,
  Bandage,
  Banana,
  Beef,
  Carrot,
  Citrus,
  Cookie,
  CupSoda,
  Croissant,
  Droplet,
  Drumstick,
  Egg,
  Fish,
  Flame,
  GlassWater,
  HeartPulse,
  IceCreamCone,
  Layers,
  Leaf,
  Lightbulb,
  Microscope,
  Milk,
  Nut,
  Package,
  Pill,
  Salad,
  Send,
  ShieldPlus,
  ShoppingBasket,
  Soup,
  SprayCan,
  Stethoscope,
  Syringe,
  Thermometer,
  Utensils,
  WashingMachine,
  Wheat,
  Wine,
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
  /** Tailwind `bg-*-50` tint: the stage of a grid card, a category tile. */
  accent: string;
  /** Tailwind `text-*` for an icon sitting on that tint. */
  ink: string;
}

export const CATEGORY_META: Record<CategorySlug, CategoryMeta> = {
  food: {
    title: 'Food',
    tagline: 'Hot meals from local kitchens',
    icon: Utensils,
    accent: 'bg-orange-50',
    ink: 'text-orange-600',
  },
  groceries: {
    title: 'Groceries',
    tagline: 'Fresh from Eke, Oyeagu, Afor, Nkwo',
    icon: ShoppingBasket,
    accent: 'bg-emerald-50',
    ink: 'text-emerald-600',
  },
  pharmacy: {
    title: 'Pharmacy',
    tagline: 'OTC, prescriptions and wellness',
    icon: Pill,
    accent: 'bg-red-50',
    ink: 'text-red-600',
  },
  other: {
    title: 'Gas & home',
    tagline: 'Refills and household essentials',
    icon: Flame,
    accent: 'bg-blue-50',
    ink: 'text-blue-600',
  },
  errand: {
    title: 'Custom errand',
    tagline: 'Send a runner for anything',
    icon: Send,
    accent: 'bg-purple-50',
    ink: 'text-diaspora-from',
  },
};

/**
 * Which `admin_settings` flag, if any, gates a category.
 *
 * Only the two ops actually named. `features.fuel_category` and
 * `features.parcels_category` are both `false` and both refer to tiles the
 * fixtures invented — there is no `fuel` or `parcels` value in
 * `vendor_category`, so those tiles always led to an empty page. `other` is the
 * enum's catch-all, not "fuel": Ikenna Gas & Household lives there, is open,
 * and has eight things for sale, so gating it on the fuel flag would have hidden
 * a working stall behind a flag that was never about it. It answers to the only
 * rule that matters for an ungated category — is there anything behind it.
 */
export const CATEGORY_FLAG: Partial<Record<CategorySlug, string>> = {
  pharmacy: 'features.pharmacy_category',
  errand: 'features.custom_errands',
};

export function categoryTitle(slug: CategorySlug): string {
  return CATEGORY_META[slug].title;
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

/**
 * The item's own name, which is the most specific real thing we have. A shelf of
 * eight Packaged items all drawn as a cardboard box tells a customer nothing;
 * milk, noodles and a tin of Milo tell them where to look.
 *
 * **Matched in array order, not by length.** A named dish beats an ingredient,
 * and an ingredient beats a seasoning — "Peppered goat meat" is goat, and
 * "Vegetable oil" is oil. Sorting by needle length gets both of those wrong,
 * which is how it was written first.
 */
const NAME_ICONS: readonly (readonly [string, LucideIcon])[] = [
  // Named dishes and brands
  ['jollof', Utensils],
  ['fried rice', Utensils],
  ['spaghetti', Utensils],
  ['amala', Utensils],
  ['ewa agoyin', Utensils],
  ['indomie', Soup],
  ['noodle', Soup],
  ['abacha', Salad],
  ['nkwobi', Beef],
  ['moi moi', Nut],
  ['masa', Croissant],
  ['bole', Carrot],
  ['suya', Beef],
  ['kilishi', Beef],
  ['soup', Soup],
  ['stew', Soup],
  // Protein
  ['catfish', Fish],
  ['stockfish', Fish],
  ['crayfish', Fish],
  ['dry fish', Fish],
  ['fish', Fish],
  ['snail', Fish],
  ['goat', Beef],
  ['beef', Beef],
  ['ram', Beef],
  ['gizzard', Drumstick],
  ['chicken', Drumstick],
  ['kebab', Drumstick],
  ['assorted meat', Beef],
  ['meat', Beef],
  ['egg', Egg],
  // Dairy and bakery
  ['peak milk', Milk],
  ['milk', Milk],
  ['milo', Milk],
  ['yoghurt', Milk],
  ['bread', Croissant],
  ['loaf', Croissant],
  // Staples
  ['rice', Wheat],
  ['garri', Wheat],
  ['semovita', Wheat],
  ['sugar', Wheat],
  ['beans', Nut],
  ['egusi', Nut],
  ['groundnut', Nut],
  // Liquids — before produce, so "vegetable oil" is oil and not a leaf
  ['palm wine', Wine],
  ['wine', Wine],
  ['palm oil', Droplet],
  ['oil', Droplet],
  ['kerosene', Droplet],
  ['water', GlassWater],
  // Drinks
  ['zobo', CupSoda],
  ['chapman', CupSoda],
  ['fanta', CupSoda],
  ['coke', CupSoda],
  ['malt', CupSoda],
  ['smoothie', CupSoda],
  // Produce
  ['plantain', Banana],
  ['banana', Banana],
  ['tomato', Apple],
  ['pepper', Citrus],
  ['onion', Citrus],
  ['yam', Carrot],
  ['potato', Carrot],
  ['cassava', Carrot],
  ['cocoyam', Carrot],
  ['corn', Carrot],
  ['ugu', Leaf],
  ['okro', Leaf],
  ['okra', Leaf],
  ['bitter leaf', Leaf],
  ['ugba', Leaf],
  ['vegetable', Leaf],
  ['leaf', Leaf],
  // Household
  ['gas', Flame],
  ['candle', Flame],
  ['match', Flame],
  ['coil', Flame],
  ['torch', Lightbulb],
  ['broom', WashingMachine],
  ['bucket', WashingMachine],
  ['detergent', WashingMachine],
  // Pharmacy
  ['sanitizer', SprayCan],
  ['antiseptic', SprayCan],
  ['mask', ShieldPlus],
  ['plaster', Bandage],
  ['test kit', Microscope],
  ['strips', Microscope],
  ['insulin', Syringe],
  ['syrup', Thermometer],
  ['multivitamin', HeartPulse],
  ['vitamin', HeartPulse],
  ['zinc', HeartPulse],
];

export function itemIcon(
  item: Pick<CatalogueItem, 'kind' | 'name' | 'section' | 'vendorCategory'>,
): LucideIcon {
  const name = item.name.toLowerCase();
  for (const [needle, icon] of NAME_ICONS) if (name.includes(needle)) return icon;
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

/**
 * The unit as a card should print it — or nothing, when the name already says it.
 *
 * Vendors type the unit into the name, because that is how a stall writes a
 * price list: "Okro · bunch", "Milo · 400g tin", "Rice · 5kg bag". Appending
 * `unitLabel` to that gives "Okro · bunch · per bunch", and at Eke Market Fresh
 * seven of eight cards read like that (Lot A, 05-FINDINGS 5).
 *
 * So: take what the vendor typed after the last `·` or comma, and if it ends in
 * the unit — the column's own word, or the word inside its label, case
 * insensitive, singular or plural — the name has already said it and the suffix
 * is dropped. "Beans · custard" loses "per cup" because the column is
 * `custard`; "Egusi · cup" loses it because the label is.
 *
 * WHERE THE TWO DISAGREE, BOTH ARE PRINTED. "Indomie · carton" is priced `per
 * crate`, and a customer buying a carton of noodles needs to see that the stall
 * thinks it is selling a crate before they order eight of them. Hiding one of
 * two numbers that contradict each other is not tidying, it is choosing which
 * one to be wrong with.
 */
export function unitSuffix(name: string, unit: string | null): string | null {
  const label = unitLabel(unit);
  if (!label || !unit) return label;

  const tail = name.split(/[·,]/).pop()?.trim().toLowerCase() ?? '';
  if (!tail) return label;

  // The column's own word, and the noun inside its label ("per cup" -> "cup").
  const words = [unit.toLowerCase(), label.toLowerCase().replace(/^per\s+/, '')];
  const saidAlready = words.some((w) => {
    if (!/^[a-z]+$/.test(w)) return false;
    // A word boundary, so "carton" is not matched by "ton".
    return new RegExp(`(^|[^a-z])${w}s?$`).test(tail);
  });
  return saidAlready ? null : label;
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
