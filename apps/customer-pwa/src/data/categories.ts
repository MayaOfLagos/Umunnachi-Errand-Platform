import type { LucideIcon } from 'lucide-react';
import { Utensils, ShoppingBasket, Pill, Send, Fuel, Package } from 'lucide-react';

export interface Category {
  slug: string;
  title: string;
  tagline: string;
  icon: LucideIcon;
  gradient: string; // tailwind classes for the icon well
  accent: string; // ring/background accent
}

export const categories: Category[] = [
  {
    slug: 'food',
    title: 'Food',
    tagline: 'Hot meals from local kitchens',
    icon: Utensils,
    gradient: 'from-orange-400 to-orange-600',
    accent: 'bg-orange-50',
  },
  {
    slug: 'groceries',
    title: 'Groceries',
    tagline: 'Fresh from Eke, Nkwo, Afor',
    icon: ShoppingBasket,
    gradient: 'from-emerald-500 to-emerald-700',
    accent: 'bg-emerald-50',
  },
  {
    slug: 'pharmacy',
    title: 'Pharmacy',
    tagline: 'OTC + prescriptions',
    icon: Pill,
    gradient: 'from-red-500 to-rose-600',
    accent: 'bg-red-50',
  },
  {
    slug: 'errand',
    title: 'Zipu m',
    tagline: 'Send a runner for anything',
    icon: Send,
    gradient: 'from-diaspora-from to-diaspora-to',
    accent: 'bg-purple-50',
  },
  {
    slug: 'fuel',
    title: 'Fuel',
    tagline: 'PMS + diesel to your gen',
    icon: Fuel,
    gradient: 'from-blue-500 to-blue-700',
    accent: 'bg-blue-50',
  },
  {
    slug: 'parcels',
    title: 'Parcels',
    tagline: 'Send + collect packages',
    icon: Package,
    gradient: 'from-amber-500 to-orange-600',
    accent: 'bg-amber-50',
  },
];
