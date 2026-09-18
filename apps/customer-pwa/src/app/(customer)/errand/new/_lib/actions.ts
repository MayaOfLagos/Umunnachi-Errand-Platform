'use server';

/**
 * The errand form's one server action (fix-second R4): once a wallet errand is
 * placed and paid, start the rider search. `place_order` itself runs from the
 * browser with the customer's JWT; this only fires `dispatch-order`, after the
 * response, for an errand the database says is paid and waiting for a rider.
 */
import { dispatchIfReadyErrand } from '@/lib/errand-dispatch';

export async function startErrandDispatch(orderId: string): Promise<{ scheduled: boolean }> {
  return { scheduled: await dispatchIfReadyErrand(orderId) };
}
