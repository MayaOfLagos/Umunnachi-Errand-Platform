/**
 * Shared Commerce types + label maps. `lib/status.ts` (Amara's kit) only covers
 * enums with a status-badge role; `vendor_category`, `menu_section` and `inventory_unit`
 * are plain classifications, so their labels live here instead of forking the kit.
 */
import type { Database } from '@errand/db-types';

export type VendorRow = Database['public']['Views']['admin_vendors']['Row'];
export type MenuItemRow = Database['public']['Views']['admin_menu_items']['Row'];
export type CategoryRow = Database['public']['Views']['admin_categories']['Row'];

export type VendorStatus = Database['public']['Enums']['vendor_status'];
export type VendorCategory = Database['public']['Enums']['vendor_category'];
export type MenuSection = Database['public']['Enums']['menu_section'];
export type InventoryUnit = Database['public']['Enums']['inventory_unit'];
export type MenuItemKind = 'menu' | 'inventory';

export const VENDOR_CATEGORIES: readonly VendorCategory[] = [
  'food',
  'groceries',
  'pharmacy',
  'other',
];

export const VENDOR_CATEGORY_LABELS: Record<VendorCategory, string> = {
  food: 'Food',
  groceries: 'Groceries',
  pharmacy: 'Pharmacy',
  other: 'Other',
};

export const MENU_SECTIONS: readonly MenuSection[] = [
  'starter',
  'main',
  'side',
  'drink',
  'dessert',
  'combo',
  'other',
];

export const MENU_SECTION_LABELS: Record<MenuSection, string> = {
  starter: 'Starter',
  main: 'Main',
  side: 'Side',
  drink: 'Drink',
  dessert: 'Dessert',
  combo: 'Combo',
  other: 'Other',
};

export const INVENTORY_UNITS: readonly InventoryUnit[] = [
  'piece',
  'paint',
  'custard',
  'bottle',
  'tuber',
  'basket',
  'bag',
  'kg',
  'gram',
  'litre',
  'pack',
  'crate',
  'bunch',
  'roll',
  'tin',
];

export const INVENTORY_UNIT_LABELS: Record<InventoryUnit, string> = {
  piece: 'Piece',
  paint: 'Paint (rubber)',
  custard: 'Custard bowl',
  bottle: 'Bottle',
  tuber: 'Tuber',
  basket: 'Basket',
  bag: 'Bag',
  kg: 'Kilogram',
  gram: 'Gram',
  litre: 'Litre',
  pack: 'Pack',
  crate: 'Crate',
  bunch: 'Bunch',
  roll: 'Roll',
  tin: 'Tin',
};

/** A curated set of lucide icon names for the category picker — matches the seeded rows. */
export const CATEGORY_ICONS: readonly string[] = [
  'utensils',
  'shopping-basket',
  'pill',
  'package',
  'fuel',
  'package-check',
  'shopping-cart',
  'coffee',
  'shirt',
  'wrench',
  'gift',
  'book-open',
];

export function sectionLabel(kind: MenuItemKind, section: string | null): string {
  if (!section) return kind === 'inventory' ? 'Uncategorised' : '—';
  if (kind === 'menu') return MENU_SECTION_LABELS[section as MenuSection] ?? section;
  return section;
}
