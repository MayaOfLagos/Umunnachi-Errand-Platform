'use server';

/**
 * Paying, from the customer app's side.
 *
 * Three server actions, all of which go through the `payments-checkout` and
 * `payments-verify` edge functions rather than talking to Paystack. That is not
 * indirection for its own sake: the Paystack secret lives only in the function
 * environment, and a card number is typed on Paystack's hosted page and never
 * reaches this app, this server or this database.
 *
 * Nothing here sends a price. `payForOrder` hands `place_order` a cart and the
 * server prices it (contract §2); `startTopUp` sends an amount the customer
 * chose and `customer_start_topup` checks it against `payments.min_topup_kobo`
 * server-side, so the check cannot be skipped by posting a payload by hand.
 *
 * Every action answers with a result object instead of throwing, because the
 * useful half of a payment failure is the sentence: "₦1,240 short" is something
 * a customer can act on and "Something went wrong" is not.
 */
import { randomUUID } from 'node:crypto';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { EdgeFunctionError, invokeEdgeFunction } from '@/lib/edge';
import { dispatchIfReadyErrand } from '@/lib/errand-dispatch';
import { formatNaira } from '@/lib/format';

export type PayResult<T> =
  | { ok: true; data: T }
  /** `code` is the machine name (`insufficient_wallet_balance`); `message` is for a person. */
  | { ok: false; code: string; message: string; detail?: string | null };

export interface OrderPayment {
  state: 'settled' | 'redirect' | 'pending' | 'failed';
  method: string;
  reference: string | null;
  intent_id: string | null;
  authorization_url: string | null;
}

export interface PlacedOrder {
  order_id: string;
  ref: string;
  status: string;
  subtotal_kobo: number;
  delivery_fee_kobo: number;
  service_fee_kobo: number;
  tip_kobo: number;
  total_kobo: number;
  payment: OrderPayment;
  replayed?: boolean;
}

export interface TopUp {
  intent_id: string;
  reference: string;
  amount_kobo: number;
  state: string;
  authorization_url: string | null;
  replayed?: boolean;
}

/** A key the customer's retry can reuse, so a double tap is one charge. */
export async function newIdempotencyKey(): Promise<string> {
  return randomUUID();
}

async function returnOrigin(): Promise<string> {
  const h = await headers();
  const proto = h.get('x-forwarded-proto') ?? 'http';
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  return `${proto}://${host}`;
}

/**
 * Place the order and start paying for it.
 *
 * `payload` is the `place_order` payload: type, vendor_id, items, dropoff,
 * tip_kobo, payment_method, notes and idempotency_key. It must not contain any
 * `*_kobo` but `tip_kobo` — the RPC refuses the whole payload if it does, which
 * is the point.
 *
 * On `settled` (wallet, or cash while it is switched on) the order is already
 * with the vendor. On `redirect` the order exists at `created`, invisible to the
 * vendor, and the customer goes to `authorization_url`; it only reaches the
 * vendor when Paystack confirms.
 */
export async function payForOrder(
  payload: Record<string, unknown>,
): Promise<PayResult<PlacedOrder>> {
  try {
    const res = await invokeEdgeFunction<{ configured: boolean; order: PlacedOrder }>(
      'payments-checkout',
      { kind: 'order', payload, callback_url: `${await returnOrigin()}/payment/return` },
    );
    if (!res.configured && res.order?.payment?.state === 'redirect') {
      return {
        ok: false,
        code: 'not_configured',
        message:
          'Card payments are not set up on this server yet. Pay from your Errand wallet, or try again later.',
      };
    }
    revalidatePath('/wallet');
    revalidatePath('/orders');
    return { ok: true, data: res.order };
  } catch (e) {
    return failure(e);
  }
}

export interface ResumedPayment {
  resumable: boolean;
  state: string;
  order_id: string;
  ref: string;
  reason?: string;
  intent_id?: string;
  reference?: string;
  authorization_url?: string | null;
  total_kobo?: number;
}

/**
 * Finish paying for an order already sitting at `created`.
 *
 * A card customer who closes the Paystack tab leaves one behind: real, priced,
 * invisible to the vendor, nothing charged. `place_order` cannot be replayed to
 * rescue it — a replay needs the original idempotency key and the browser threw
 * that away on navigation — so the server reads the order and its intents and
 * hands back the live checkout url, or mints the next attempt.
 *
 * Answers `[somto -> Ekene]` in 05-REQUESTS.md.
 */
export async function resumePayment(orderId: string): Promise<PayResult<ResumedPayment>> {
  if (!orderId) return { ok: false, code: 'order_id_required', message: 'No order to pay for.' };
  try {
    const res = await invokeEdgeFunction<{ configured: boolean; resume: ResumedPayment }>(
      'payments-checkout',
      { kind: 'resume', order_id: orderId, callback_url: `${await returnOrigin()}/payment/return` },
    );
    if (!res.configured && res.resume?.resumable) {
      return {
        ok: false,
        code: 'not_configured',
        message:
          'Card payments are not set up on this server yet. Your order is saved and nothing has been charged.',
      };
    }
    return { ok: true, data: res.resume };
  } catch (e) {
    return failure(e);
  }
}

/** Start a Paystack top-up. Returns the url the customer has to visit. */
export async function startTopUp(
  amountKobo: number,
  idempotencyKey: string,
): Promise<PayResult<TopUp & { configured: boolean }>> {
  if (!Number.isInteger(amountKobo) || amountKobo <= 0) {
    return { ok: false, code: 'invalid_amount', message: 'Enter an amount to add.' };
  }
  try {
    const res = await invokeEdgeFunction<{ configured: boolean; topup: TopUp }>(
      'payments-checkout',
      {
        kind: 'wallet_topup',
        amount_kobo: amountKobo,
        idempotency_key: idempotencyKey,
        callback_url: `${await returnOrigin()}/payment/return`,
      },
    );
    if (!res.configured) {
      return {
        ok: false,
        code: 'not_configured',
        message:
          'Top-ups are not set up on this server yet. Nothing has been charged — ask Errand support to add money for now.',
      };
    }
    return { ok: true, data: { ...res.topup, configured: true } };
  } catch (e) {
    return failure(e);
  }
}

/**
 * Confirm a payment the customer has just come back from.
 *
 * The webhook is the path that always fires; this is the path that fires while
 * they are still looking at the screen. Both end in the same idempotent apply,
 * so whichever arrives second changes nothing.
 */
export async function verifyPayment(
  reference: string,
): Promise<PayResult<{ applied: boolean; status: string; state: Record<string, unknown> | null }>> {
  const ref = reference.trim();
  if (!ref) return { ok: false, code: 'reference_required', message: 'No payment to check.' };
  try {
    const res = await invokeEdgeFunction<{
      configured: boolean;
      applied: boolean;
      status: string;
      state: Record<string, unknown> | null;
    }>('payments-verify', { reference: ref });
    if (!res.configured) {
      return {
        ok: false,
        code: 'not_configured',
        message: 'Payments are not set up on this server yet.',
      };
    }
    // No `revalidatePath` here, deliberately. This one is awaited by the
    // /payment/return SERVER COMPONENT, and revalidating during a render throws
    // — which the catch below then reports as "we could not reach the payment
    // service" over a payment that in fact went through perfectly. Nothing needs
    // busting anyway: the wallet page is force-dynamic and the order pages read
    // live. Cost me a screenshot to find; leaving the reason here so it is not
    // re-added.

    // Fix-second R4. A card-paid custom errand has no stall to send it to
    // dispatch, so the return from Paystack does. It reads the order rather than
    // `applied`: the webhook usually confirms first, and then this call only
    // answers `already_captured` for an errand that still needs a rider.
    const orderId = typeof res.state?.order_id === 'string' ? res.state.order_id : null;
    if (res.status === 'success' && orderId) {
      await dispatchIfReadyErrand(orderId).catch(() => false);
    }

    return { ok: true, data: { applied: res.applied, status: res.status, state: res.state } };
  } catch (e) {
    return failure(e);
  }
}

// ---------------------------------------------------------------------------
// Turning a Postgres error code into a sentence
// ---------------------------------------------------------------------------

function failure(e: unknown): { ok: false; code: string; message: string; detail?: string | null } {
  if (e instanceof EdgeFunctionError) {
    if (e.code === 'unauthenticated') {
      return {
        ok: false,
        code: 'unauthenticated',
        message: 'Your session has expired. Sign in again.',
      };
    }
    const body = e.body as { error?: string; message?: string; detail?: string } | null;
    const code = body?.error ?? e.code;
    return {
      ok: false,
      code,
      message: humanMessage(code, body?.detail ?? null, body?.message),
      detail: body?.detail ?? null,
    };
  }
  return {
    ok: false,
    code: 'unknown',
    message: 'We could not reach the payment service. Nothing has been charged — try again.',
  };
}

/**
 * `insufficient_wallet_balance` carries its shortfall in the DETAIL, in kobo:
 * "balance 120000 kobo, order needs 244000 kobo, short by 124000 kobo". Naming
 * the number is the whole difference between a refusal a customer can fix and
 * one they can only stare at.
 */
function humanMessage(code: string, detail: string | null, fallback?: string): string {
  switch (code) {
    case 'insufficient_wallet_balance': {
      const short = detail?.match(/short by (\d+) kobo/);
      return short
        ? `Your wallet is ${formatNaira(Number(short[1]))} short. Add money, or pay by card instead.`
        : 'Your wallet does not cover this order. Add money, or pay by card instead.';
    }
    case 'below_minimum_topup': {
      const min = detail?.match(/minimum is (\d+) kobo/);
      return min
        ? `The smallest top-up is ${formatNaira(Number(min[1]))}.`
        : 'That top-up is below the minimum.';
    }
    case 'wallet_rate_limited': {
      if (fallback?.trim()) return fallback.trim();
      try {
        if (detail) {
          const parsed = JSON.parse(detail) as {
            window_minutes?: number;
            used_count?: number;
            retry_after_seconds?: number;
          };
          const mins = Math.max(1, Math.ceil((parsed.retry_after_seconds ?? 60) / 60));
          return `You have started ${parsed.used_count ?? 5} top-ups in the last ${parsed.window_minutes ?? 10} minutes, which is the limit. Try again in ${mins} ${mins === 1 ? 'minute' : 'minutes'}.`;
        }
      } catch {
        // detail was not JSON
      }
      return 'You have reached the top-up limit. Please wait a few minutes and try again.';
    }
    case 'below_minimum_basket':
      return 'Your basket is below this stall’s minimum order.';
    case 'wallet_payments_disabled':
      return 'Wallet payments are switched off right now. Pay by card instead.';
    case 'card_payments_disabled':
      return 'Card payments are switched off right now. Pay from your Errand wallet instead.';
    case 'cash_disabled':
      return 'Cash on delivery is not available.';
    case 'vendor_not_open':
      return 'That stall has closed. Nothing has been charged.';
    case 'item_not_available':
      return 'Something in your basket has just sold out. Check your cart and try again.';
    case 'too_many_items':
      return 'That basket is larger than Errand accepts in one order.';
    case 'topup_key_reused':
      return 'That top-up already finished. Start a new one.';
    case 'too_many_payment_attempts':
      return 'That order has been tried too many times. Nothing has been charged — message Errand support, or place it again.';
    case 'order_not_found':
      return 'We could not find that order.';
    case 'not_configured':
      return 'Card payments are not set up on this server yet.';
    case 'timeout':
    case 'network':
      return 'We could not reach the payment service. Nothing has been charged twice — try again, or open your wallet and your orders to see where you stand.';
    case 'reference_not_found':
      return 'We have no record of that payment. If you did pay, the confirmation arrives on its own — check your orders in a moment.';
    default:
      return fallback?.trim() || 'That payment could not be started. Nothing has been charged.';
  }
}
