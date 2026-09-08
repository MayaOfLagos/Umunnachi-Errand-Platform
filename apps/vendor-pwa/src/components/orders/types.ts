/**
 * Row aliases and tolerant parsers for the two jsonb columns on `vendor_order_detail`
 * (`items`, `events`) — see the view definition in
 * supabase/migrations/20260908000002_vendor_order_parties.sql for the exact shape.
 */
import type { Database } from '@errand/db-types';

export type QueueOrder = Database['public']['Views']['vendor_orders_queue']['Row'];
export type OrderDetail = Database['public']['Views']['vendor_order_detail']['Row'];

/** `vendor_orders_queue.stage` — the four tabs the queue page groups by. */
export type OrderStage =
  'new' | 'preparing' | 'ready' | 'delivering' | 'delivered' | 'disputed' | 'cancelled';

export interface OrderDetailItem {
  id: string;
  name: string;
  qty: number;
  unit: string | null;
  unit_price_kobo: number;
  subtotal_kobo: number;
  notes: string | null;
  source_type: string | null;
  source_id: string | null;
}

export function parseOrderItems(raw: unknown): OrderDetailItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null)
    .map((r) => ({
      id: String(r.id ?? ''),
      name: typeof r.name === 'string' ? r.name : 'Item',
      qty: typeof r.qty === 'number' ? r.qty : Number(r.qty ?? 1),
      unit: typeof r.unit === 'string' ? r.unit : null,
      unit_price_kobo: typeof r.unit_price_kobo === 'number' ? r.unit_price_kobo : 0,
      subtotal_kobo: typeof r.subtotal_kobo === 'number' ? r.subtotal_kobo : 0,
      notes: typeof r.notes === 'string' ? r.notes : null,
      source_type: typeof r.source_type === 'string' ? r.source_type : null,
      source_id: typeof r.source_id === 'string' ? r.source_id : null,
    }));
}

export type OrderEventActorRole = 'system' | 'customer' | 'runner' | 'vendor' | 'admin' | 'user';

export interface OrderDetailEvent {
  id: string;
  type: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: OrderEventActorRole;
  payload: unknown;
  created_at: string;
}

const ACTOR_ROLES: readonly OrderEventActorRole[] = [
  'system',
  'customer',
  'runner',
  'vendor',
  'admin',
  'user',
];

export function parseOrderEvents(raw: unknown): OrderDetailEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null)
    .map((r) => ({
      id: String(r.id ?? ''),
      type: typeof r.type === 'string' ? r.type : 'note_added',
      actor_id: typeof r.actor_id === 'string' ? r.actor_id : null,
      actor_name: typeof r.actor_name === 'string' ? r.actor_name : null,
      actor_role: ACTOR_ROLES.includes(r.actor_role as OrderEventActorRole)
        ? (r.actor_role as OrderEventActorRole)
        : 'system',
      payload: r.payload ?? null,
      created_at: typeof r.created_at === 'string' ? r.created_at : new Date(0).toISOString(),
    }))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}
