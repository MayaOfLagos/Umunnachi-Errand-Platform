'use server';

/**
 * The two things a customer can do to an order after it has arrived.
 *
 * Both are audited `security definer` RPCs that resolve the customer from the
 * JWT; neither takes a customer id. Nothing here does any arithmetic — the tip
 * amount is the only number that crosses the wire and the server decides
 * whether it is allowed.
 *
 * Errors come back as the raise codes from `20260912000005_order_tracking.sql`
 * and are turned into a sentence a customer can act on. An untranslated code is
 * shown as itself rather than swallowed into "something went wrong": a support
 * conversation goes very differently when the customer can quote the word.
 */
import { revalidatePath } from 'next/cache';
import { createServerClient } from '@errand/api-client/server';

export interface ActionResult {
  ok: boolean;
  error?: string;
  /** Set when the failure is a wallet the customer can do something about. */
  topUp?: boolean;
}

const MESSAGES: Record<string, string> = {
  not_authenticated: 'Sign in again and try that once more.',
  order_not_found: 'We cannot find that order on your account.',
  not_delivered: 'You can do this once the order has arrived.',
  no_runner: 'Nobody delivered this order, so there is nobody to thank.',
  already_rated: 'You have already rated this order. Thank you.',
  already_tipped: 'This order already carries a tip — one per order.',
  bad_stars: 'Pick between one and five stars.',
  too_many_tags: 'Choose a few of the tags, not all of them.',
  comment_too_long: 'That comment is too long. Keep it under 1,000 characters.',
  tip_out_of_range: 'That tip amount is outside what we allow on one order.',
  insufficient_funds: 'Your Errand wallet does not have enough for that tip.',
};

function translate(raw: string | undefined): { error: string; topUp: boolean } {
  const code = (raw ?? '').trim();
  const known = MESSAGES[code];
  return {
    error: known ?? code ?? 'That did not go through.',
    topUp: code === 'insufficient_funds',
  };
}

export async function rateOrder(input: {
  orderId: string;
  runnerStars: number;
  tags: string[];
  comment: string | null;
  vendorStars: number | null;
}): Promise<ActionResult> {
  const sb = await createServerClient();

  // `_comment` and `_vendor_stars` have SQL defaults, so the generated Args
  // type makes them optional rather than nullable — `undefined` is "leave it
  // out", which is exactly what an unwritten comment means.
  const { error } = await sb.rpc('customer_rate_order', {
    _order_id: input.orderId,
    _runner_stars: input.runnerStars,
    _tags: input.tags,
    _comment: input.comment ?? undefined,
    _vendor_stars: input.vendorStars ?? undefined,
  });
  if (error) return { ok: false, ...translate(error.message) };

  revalidatePath('/orders');
  revalidatePath(`/orders/${input.orderId}`);
  return { ok: true };
}

export async function tipOrder(input: {
  orderId: string;
  amountKobo: number;
}): Promise<ActionResult> {
  const sb = await createServerClient();

  const { error } = await sb.rpc('customer_tip_order', {
    _order_id: input.orderId,
    _amount_kobo: input.amountKobo,
  });
  if (error) return { ok: false, ...translate(error.message) };

  revalidatePath('/orders');
  revalidatePath(`/orders/${input.orderId}`);
  revalidatePath('/wallet');
  return { ok: true };
}
