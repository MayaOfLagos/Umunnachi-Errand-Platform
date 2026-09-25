'use server';

/**
 * The four things a customer can do to an order without going through support.
 *
 * Rate it, tip the rider, cancel it, or say it went wrong. All four are audited
 * `security definer` RPCs that resolve the customer from the JWT; none takes a
 * customer id. Nothing here does any arithmetic — the tip amount is the only
 * number that crosses the wire, and the refund on a cancel is decided and
 * returned by the server, never computed here. The drawer quotes
 * `customer_cancel_preview`; `customer_cancel_order` is what pays, with the
 * same split.
 *
 * Errors come back as the raise codes from `20260912000005_order_tracking.sql`
 * and `docs/care-build/01-CONTRACT.md` §8, and are turned into a sentence a
 * customer can act on. Where the server wrote a `hint` for a code whose right
 * wording depends on state it has and we do not — which stage the rider is at,
 * how many hours the dispute window runs — the hint is the sentence, and the
 * table below is only the fallback for a server that sent none. An untranslated
 * code is shown as itself rather than swallowed into "something went wrong": a
 * support conversation goes very differently when the customer can quote the
 * word.
 */
import { revalidatePath } from 'next/cache';
import { createServerClient } from '@errand/api-client/server';
import { getCancelPreview } from '@/lib/cancel-preview';
import type { CancelPreview, CancelReason, DisputeReason } from '@/lib/order-care';

export interface ActionResult {
  ok: boolean;
  error?: string;
  /** Set when the failure is a wallet the customer can do something about. */
  topUp?: boolean;
}

export interface CancelResult extends ActionResult {
  /** What customer_cancel_order actually put back in the wallet. */
  refundKobo?: number;
  deductionKobo?: number;
  walletCreditKobo?: number;
  destination?: string;
}

const MESSAGES: Record<string, string> = {
  not_authenticated: 'Sign in again and try that once more.',
  order_not_found: 'We cannot find that order on your account.',
  not_your_order: 'That order is not on your account.',
  not_delivered: 'You can do this once the order has arrived.',
  no_runner: 'Nobody delivered this order, so there is nobody to thank.',
  already_rated: 'You have already rated this order. Thank you.',
  already_tipped: 'This order already carries a tip — one per order.',
  bad_stars: 'Pick between one and five stars.',
  too_many_tags: 'Choose a few of the tags, not all of them.',
  comment_too_long: 'That comment is too long. Keep it under 1,000 characters.',
  tip_out_of_range: 'That tip amount is outside what we allow on one order.',
  insufficient_funds: 'Your Errand wallet does not have enough for that tip.',
  // Cancel and dispute.
  order_not_cancellable: 'This order has gone too far to cancel.',
  errand_already_bought:
    'Your rider has already bought the goods with their own money, so this errand can no longer be cancelled here. Message support about it.',
  bad_reason: 'Pick one of the reasons above.',
  already_disputed: 'This order is already with our team.',
  dispute_window_closed: 'The time to raise this one has passed — message support instead.',
  details_too_short: 'Tell us a little more — at least ten characters.',
  details_too_long: 'That is too long. Keep it under 1,000 characters.',
  bad_photo_path: 'That photo did not attach properly. Try taking it again.',
};

/**
 * Codes whose sentence belongs to the server.
 *
 * `order_not_cancellable` depends on exactly where the rider is — already
 * arrived, already under review, already with the rider — and the RPC writes a
 * different hint for each. Quoting it beats paraphrasing a state this process
 * does not hold.
 */
const HINT_FIRST = new Set(['order_not_cancellable']);

/**
 * Codes the app says better than the server, using the number the server sent.
 *
 * `dispute_window_closed` arrives with `detail` set to the window in hours and
 * a hint that reads "within 48. hours of delivery" — the setting interpolated
 * mid-sentence, full stop and all. The number is the useful half and it is
 * right; the sentence around it is ours to write, and this one also says the
 * thing the hint does not: that there is still somewhere to go.
 */
const COMPOSED: Record<string, (detail: string) => string> = {
  dispute_window_closed: (hours) =>
    `There is a ${hours}-hour window to raise a problem after a delivery, and this one has closed. Message support anyway — they can still look at it.`,
};

interface RpcError {
  message?: string;
  hint?: string | null;
  details?: string | null;
}

function translate(error: RpcError | null | undefined): { error: string; topUp: boolean } {
  const code = (error?.message ?? '').trim();
  const hint = (error?.hint ?? '').trim();
  const detail = (error?.details ?? '').trim();
  const known = MESSAGES[code];
  const composed = detail && COMPOSED[code] ? COMPOSED[code]!(detail) : '';
  const sentence = composed || (HINT_FIRST.has(code) ? hint || known : known || hint);

  return {
    error: sentence || code || 'That did not go through.',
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
  if (error) return { ok: false, ...translate(error) };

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
  if (error) return { ok: false, ...translate(error) };

  revalidatePath('/orders');
  revalidatePath(`/orders/${input.orderId}`);
  revalidatePath('/wallet');
  return { ok: true };
}

/**
 * The cancel preview again, asked when the drawer opens.
 *
 * The page rendered one already; this is the same question a moment later, so
 * that what the customer reads when they confirm is what the order is now — a
 * stall that accepted in between changes the answer, and the realtime refresh
 * is not something to bet a promise about money on.
 */
export async function previewCancel(orderId: string): Promise<CancelPreview | null> {
  return getCancelPreview(orderId);
}

/**
 * Cancel, and say what came back.
 *
 * The refund in the result is the server's figure, not the drawer's: the
 * customer is told what actually landed in their wallet even if the order
 * moved between the preview and the tap.
 */
export async function cancelOrder(input: {
  orderId: string;
  reason: CancelReason;
}): Promise<CancelResult> {
  const sb = await createServerClient();

  const { data, error } = await sb.rpc('customer_cancel_order', {
    _order_id: input.orderId,
    _reason: input.reason,
  });
  if (error) return { ok: false, ...translate(error) };

  const row = (data ?? {}) as {
    refund_kobo?: number;
    deduction_kobo?: number;
    wallet_credit_kobo?: number;
    destination?: string;
  };
  revalidatePath('/orders');
  revalidatePath(`/orders/${input.orderId}`);
  revalidatePath('/wallet');
  revalidatePath('/');
  const refundKobo = Number(row.refund_kobo ?? 0);
  const deductionKobo = Number(row.deduction_kobo ?? 0);
  const walletCreditKobo =
    row.wallet_credit_kobo != null
      ? Number(row.wallet_credit_kobo)
      : Math.max(0, refundKobo - deductionKobo);

  return {
    ok: true,
    refundKobo,
    deductionKobo,
    walletCreditKobo,
    destination: row.destination ?? 'wallet',
  };
}

/**
 * Raise a dispute. No money moves here and the drawer says so — the money is
 * decided by `admin_resolve_dispute`, which this build does not touch.
 *
 * `_photo_path` is an object path inside `order-media`, never a URL: the bucket
 * is private, a signed URL expires, and what the admin queue needs to re-sign
 * later is the path. The same rule the runner app's proof photo follows.
 */
export async function disputeOrder(input: {
  orderId: string;
  reason: DisputeReason;
  details: string;
  photoPath: string | null;
}): Promise<ActionResult> {
  const sb = await createServerClient();

  const { error } = await sb.rpc('customer_dispute_order', {
    _order_id: input.orderId,
    _reason: input.reason,
    _details: input.details,
    _photo_path: input.photoPath ?? undefined,
  });
  if (error) return { ok: false, ...translate(error) };

  revalidatePath('/orders');
  revalidatePath(`/orders/${input.orderId}`);
  return { ok: true };
}
