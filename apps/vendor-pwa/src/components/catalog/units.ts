/**
 * Local-market inventory units — plural-aware labels so "1 basket" / "6 baskets" reads
 * right, and the `<select>` options for the inventory form. Client-safe (no imports of
 * server-only code).
 */
import { formatNumber } from '@/lib/format';
import type { InventoryUnit } from '@/components/catalog/types';

const UNIT_LABELS: Record<InventoryUnit, { singular: string; plural: string }> = {
  piece: { singular: 'piece', plural: 'pieces' },
  paint: { singular: 'paint', plural: 'paints' },
  custard: { singular: 'custard', plural: 'custards' },
  bottle: { singular: 'bottle', plural: 'bottles' },
  tuber: { singular: 'tuber', plural: 'tubers' },
  basket: { singular: 'basket', plural: 'baskets' },
  bag: { singular: 'bag', plural: 'bags' },
  kg: { singular: 'kg', plural: 'kg' },
  gram: { singular: 'gram', plural: 'grams' },
  litre: { singular: 'litre', plural: 'litres' },
  pack: { singular: 'pack', plural: 'packs' },
  crate: { singular: 'crate', plural: 'crates' },
  bunch: { singular: 'bunch', plural: 'bunches' },
  roll: { singular: 'roll', plural: 'rolls' },
  tin: { singular: 'tin', plural: 'tins' },
};

export const UNIT_OPTIONS: ReadonlyArray<{ value: InventoryUnit; label: string }> = (
  Object.keys(UNIT_LABELS) as InventoryUnit[]
).map((value) => {
  const label = UNIT_LABELS[value].plural;
  return { value, label: label.charAt(0).toUpperCase() + label.slice(1) };
});

/** "basket" / "baskets" for the given quantity — `kg` never pluralises. */
export function unitLabel(unit: InventoryUnit | null | undefined, qty: number): string {
  if (!unit) return '';
  const meta = UNIT_LABELS[unit];
  if (!meta) return unit;
  return Math.abs(qty) === 1 ? meta.singular : meta.plural;
}

/** "6 baskets", "1 tuber", "24 paints" — the unit-aware quantity string used everywhere. */
export function formatStock(
  qty: number | null | undefined,
  unit: InventoryUnit | null | undefined,
): string {
  const n = qty ?? 0;
  const label = unitLabel(unit, n);
  return label ? `${formatNumber(n)} ${label}` : formatNumber(n);
}
