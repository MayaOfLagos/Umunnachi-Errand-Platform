/**
 * How a stage is drawn, shared by the list and the tracking page.
 *
 * `lib/order-display.ts` decides what an order is CALLED; this decides what
 * colour it is. They are separate on purpose: the words are shared with the
 * home banner and the runner-facing copy, the colours are this rebuild's, and
 * the design contract (`docs/customer-build/01-DESIGN.md`) is what they answer
 * to — orange is the live state and nothing else, so every surface that is not
 * moving has to be told what it is instead.
 *
 * The progress numbers are the home banner's, repeated rather than imported:
 * `components/active-order-banner.tsx` keeps them module-local and is frozen
 * for this phase. Asked for in `06-REQUESTS.md`; if the supervisor moves them
 * into `lib/order-display.ts` this table goes away and both callers point there.
 */
import {
  Flame,
  Package,
  Pill,
  Send,
  ShoppingBasket,
  Store,
  Utensils,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { categoryGlyph, stageMeta } from '@/lib/order-display';
import type { OrderRow, OrderStage } from '@/lib/orders';

const PROGRESS: Partial<Record<OrderStage, number>> = {
  placed: 0.2,
  preparing: 0.45,
  finding_rider: 0.65,
  delivering: 0.88,
};

/** 0 when there is no bar to draw: nothing is moving, so nothing fills. */
export function stageProgress(stage: OrderStage): number {
  return PROGRESS[stage] ?? 0;
}

/**
 * The 4px rail down the left of a card. Orange is reserved for an order that
 * is actually moving; an unpaid one gets ink because the customer, not the
 * platform, is the thing holding it up, and a dead one gets a hairline.
 */
export function railClass(stage: OrderStage): string {
  if (stage === 'awaiting_payment' || stage === 'disputed') return 'bg-ink';
  if (stage === 'delivered') return 'bg-emerald-500';
  return stageMeta(stage).live ? 'bg-orange-500' : 'bg-cream-200';
}

/** The eyebrow above the title, in the same vocabulary as the rail. */
export function stageTextClass(stage: OrderStage): string {
  if (stage === 'awaiting_payment') return 'text-ink-muted';
  if (stage === 'disputed') return 'text-ink';
  if (stage === 'delivered') return 'text-emerald-700';
  return stageMeta(stage).live ? 'text-orange-600' : 'text-ink-muted';
}

const GLYPHS: Record<string, LucideIcon> = {
  package: Package,
  utensils: Utensils,
  'shopping-basket': ShoppingBasket,
  pill: Pill,
  store: Store,
};

/**
 * The mark on an order's tile: the wallet when nobody has been paid yet.
 *
 * `categoryGlyph` answers `store` for the `other` category, which is the
 * catch-all Ikenna Gas & Household lives in; the rest of the app draws that
 * one as a flame, and a row that disagrees with the stall card it came from
 * is a small lie about which shop this was.
 */
export function orderIcon(o: OrderRow): LucideIcon {
  if (o.stage === 'awaiting_payment') return Wallet;
  if (o.type === 'custom_errand') return Send;
  if (o.vendor_category === 'other') return Flame;
  return GLYPHS[categoryGlyph(o)] ?? Store;
}

/**
 * The tile behind that mark, from the same `CATEGORY_META` table the stall and
 * product cards tint their stages with, so a row and a card agree about what
 * colour a pharmacy is. Kept as a local table rather than importing the
 * catalogue's: an order carries `vendor_category`, not a `CategorySlug`, and a
 * custom errand has no vendor at all.
 */
const TINTS: Record<string, { tile: string; mark: string }> = {
  food: { tile: 'bg-orange-50', mark: 'text-orange-600' },
  groceries: { tile: 'bg-emerald-50', mark: 'text-emerald-600' },
  pharmacy: { tile: 'bg-red-50', mark: 'text-red-600' },
  other: { tile: 'bg-blue-50', mark: 'text-blue-600' },
  errand: { tile: 'bg-purple-50', mark: 'text-diaspora-from' },
};

export function orderTint(o: OrderRow): { tile: string; mark: string } {
  if (o.stage === 'awaiting_payment') return { tile: 'bg-cream-100', mark: 'text-ink-faint' };
  if (o.type === 'custom_errand') return TINTS.errand!;
  return TINTS[o.vendor_category ?? 'other'] ?? { tile: 'bg-cream-100', mark: 'text-ink-muted' };
}
