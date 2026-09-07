import {
  BookOpenIcon,
  CoffeeIcon,
  FuelIcon,
  GiftIcon,
  PackageCheckIcon,
  PackageIcon,
  PillIcon,
  ShirtIcon,
  ShoppingBasketIcon,
  ShoppingCartIcon,
  UtensilsIcon,
  WrenchIcon,
  type LucideIcon,
} from 'lucide-react';

/** Lucide component for each name in `CATEGORY_ICONS` (`components/commerce/types.ts`).
 * Shared by the picker (`category-dialog.tsx`) and the list's row icon (`categories-table.tsx`). */
export const CATEGORY_ICON_COMPONENTS: Record<string, LucideIcon> = {
  utensils: UtensilsIcon,
  'shopping-basket': ShoppingBasketIcon,
  pill: PillIcon,
  package: PackageIcon,
  fuel: FuelIcon,
  'package-check': PackageCheckIcon,
  'shopping-cart': ShoppingCartIcon,
  coffee: CoffeeIcon,
  shirt: ShirtIcon,
  wrench: WrenchIcon,
  gift: GiftIcon,
  'book-open': BookOpenIcon,
};

export function categoryIcon(name: string | null | undefined): LucideIcon {
  return (name && CATEGORY_ICON_COMPONENTS[name]) || PackageIcon;
}
