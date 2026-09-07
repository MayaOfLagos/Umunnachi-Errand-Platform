import type { Database } from '@errand/db-types';

export type OrderEventType = Database['public']['Enums']['order_event_type'];

/** Human label per `order_events.type`. Shared by the dashboard activity table and the header bell. */
export const eventLabel: Record<string, string> = {
  created: 'Order placed',
  vendor_accepted: 'Vendor accepted',
  vendor_declined: 'Vendor declined',
  preparing_started: 'Preparing',
  ready_for_pickup: 'Ready for pickup',
  runner_offered: 'Runner offered',
  runner_accepted: 'Runner accepted',
  runner_declined: 'Runner declined',
  picked_up: 'Picked up',
  en_route: 'En route',
  delivered: 'Delivered',
  cancelled_by_customer: 'Cancelled by customer',
  cancelled_by_vendor: 'Cancelled by vendor',
  cancelled_by_admin: 'Cancelled by admin',
  dispute_resolved: 'Dispute resolved',
  runner_reassigned: 'Runner reassigned',
  redispatched: 'Re-dispatched',
  failed_no_runner: 'No runner found',
  refunded: 'Refunded',
  disputed: 'Disputed',
  note_added: 'Note added',
};

export type EventTone = 'default' | 'secondary' | 'destructive' | 'outline';

/** Badge variant for an event type: green-ish success, red for anything that needs ops attention. */
export function eventTone(type: string): EventTone {
  if (type === 'delivered') return 'default';
  if (type.startsWith('cancelled') || type === 'failed_no_runner' || type === 'disputed')
    return 'destructive';
  if (type === 'created') return 'outline';
  return 'secondary';
}

/**
 * Events an ops admin should be nudged about — drives the header bell.
 * Intermediate lifecycle steps (preparing, offered, picked up, en route…) are
 * deliberately excluded: they're visible on the live-orders page and would
 * bury the ones that need a human.
 */
export const ATTENTION_EVENTS: OrderEventType[] = [
  'created',
  'delivered',
  'vendor_declined',
  'runner_declined',
  'cancelled_by_customer',
  'cancelled_by_vendor',
  'failed_no_runner',
  'disputed',
  'refunded',
];
