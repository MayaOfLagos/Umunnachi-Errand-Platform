/**
 * Row shapes for the catalogue pages (`/menu`, `/inventory`, `/ratings`) — thin aliases
 * onto the generated `Database` types so the route/board files stay readable.
 */
import type { Database } from '@errand/db-types';

export type MenuRow = Database['public']['Views']['vendor_menu']['Row'];
export type InventoryEventRow = Database['public']['Views']['vendor_inventory_events']['Row'];
export type RatingRow = Database['public']['Views']['vendor_ratings']['Row'];
export type RatingsSummaryRow = Database['public']['Views']['vendor_ratings_summary']['Row'];

export type MenuSection = Database['public']['Enums']['menu_section'];
export type InventoryUnit = Database['public']['Enums']['inventory_unit'];
export type InventoryEventType = Database['public']['Enums']['inventory_event_type'];

/** `vendor_menu.kind` is untyped text on the view; narrow it once here. */
export type MenuKind = 'menu' | 'inventory';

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
  starter: 'Starters',
  main: 'Mains',
  side: 'Sides',
  drink: 'Drinks',
  dessert: 'Desserts',
  combo: 'Combos',
  other: 'Other',
};
