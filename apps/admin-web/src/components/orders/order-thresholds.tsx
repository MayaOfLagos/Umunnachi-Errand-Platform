'use client';

import * as React from 'react';

/**
 * The three ops thresholds `admin_orders` flags an order against, so the copy in
 * this app can never disagree with what the view actually did.
 *
 * `admin_orders` used to flag a stuck dispatch at a literal 10 minutes and a
 * stale order at a literal 2 hours, and `components/orders/types.ts` repeated
 * both numbers in its tooltips. Since DB-2's `20260918000032` the view reads
 * `orders.ready_pickup_timeout_minutes`, `orders.stale_hours` and
 * `orders.vendor_accept_timeout_minutes`, and an admin can move any of them —
 * at which point a sentence saying "more than 10 minutes" is simply wrong.
 *
 * Every field is nullable and every reader must cope: with no numbers the
 * tooltips name the rule instead of a figure, which is true whatever the
 * settings say. Nothing here invents a default.
 */
export interface OrderThresholds {
  readyPickupMinutes: number | null;
  staleHours: number | null;
  vendorAcceptMinutes: number | null;
}

export const NO_ORDER_THRESHOLDS: OrderThresholds = {
  readyPickupMinutes: null,
  staleHours: null,
  vendorAcceptMinutes: null,
};

const OrderThresholdsContext = React.createContext<OrderThresholds>(NO_ORDER_THRESHOLDS);

export function OrderThresholdsProvider({
  value,
  children,
}: {
  value: OrderThresholds;
  children: React.ReactNode;
}) {
  return (
    <OrderThresholdsContext.Provider value={value}>{children}</OrderThresholdsContext.Provider>
  );
}

export function useOrderThresholds(): OrderThresholds {
  return React.useContext(OrderThresholdsContext);
}
