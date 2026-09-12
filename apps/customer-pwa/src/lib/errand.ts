/**
 * The custom errand (Zipu m) — the client half.
 *
 * Three server calls and nothing else. Every figure on the page comes from one
 * of them; nothing here adds money up.
 *
 *   customer_errand_options()   what the form needs before the customer types
 *   customer_price_cart(...)    the price, from the same path place_order takes
 *   place_order(...)            the order
 *
 * `customer_errand_options` lands in `20260912000006` and `pnpm db:types` is
 * generated from the linked database, which cannot know about it until the push
 * queue reaches this slice. `callErrandOptions` is the one place that stands in
 * for the generated signature, and it stops needing to the moment types are
 * regenerated after the push.
 */
import type { createBrowserClient } from '@errand/api-client/browser';

/**
 * Whatever `@supabase/ssr` builds for this app. Taken from the factory rather
 * than imported from `@supabase/supabase-js`, which is a transitive dependency
 * here and not one this app declares — the browser and server factories return
 * the same shape, so both callers fit.
 */
type Client = ReturnType<typeof createBrowserClient>;

export interface ErrandVillage {
  id: string;
  name: string;
  lng: number;
  lat: number;
}

export interface ErrandOptions {
  enabled: boolean;
  minBudgetKobo: number;
  maxBudgetKobo: number;
  serviceFeeKobo: number;
  maxDescription: number;
  villages: ErrandVillage[];
}

/** What the migration itself defaults to, for the window before it is applied. */
export const ERRAND_FALLBACK: ErrandOptions = {
  enabled: true,
  minBudgetKobo: 10_000,
  maxBudgetKobo: 5_000_000,
  serviceFeeKobo: 50_000,
  maxDescription: 500,
  villages: [],
};

export interface ErrandQuote {
  deliveryFeeKobo: number;
  serviceFeeKobo: number;
  tipKobo: number;
  totalKobo: number;
  distanceMeters: number | null;
  pickupName: string | null;
}

export interface PlacedErrand {
  orderId: string;
  ref: string;
  status: string;
  totalKobo: number;
  paymentState: string | null;
  authorizationUrl: string | null;
}

/**
 * How the errand is being paid for. The list is the `payment_method` enum
 * (`20260911000005`), and which of them a customer is *offered* is never
 * decided here — `customer_payment_config()` says, and cash ships off.
 */
export type PaymentMethod = 'wallet' | 'card' | 'transfer' | 'cash';

export interface PaymentConfig {
  walletEnabled: boolean;
  cardEnabled: boolean;
  cashEnabled: boolean;
  walletBalanceKobo: number;
  hasWallet: boolean;
  minTopupKobo: number;
}

export const PAYMENT_FALLBACK: PaymentConfig = {
  walletEnabled: true,
  cardEnabled: true,
  cashEnabled: false,
  walletBalanceKobo: 0,
  hasWallet: false,
  minTopupKobo: 50_000,
};

export interface ErrandDropoff {
  line1: string;
  line2?: string;
  label?: string;
  lng: number;
  lat: number;
  villageId?: string;
}

function n(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : fallback;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * The payload `place_order` and `customer_price_cart` both take. Built in one
 * place so the quote and the order cannot describe different errands — the
 * whole reason `customer_price_cart` exists is that they are the same path, and
 * two payload builders would undo that on the client side.
 */
export function errandPayload(input: {
  description: string;
  budgetKobo: number;
  dropoff: ErrandDropoff;
  tipKobo?: number;
  notesForRunner?: string;
}): Record<string, unknown> {
  return {
    type: 'custom_errand',
    errand: {
      description: input.description.trim(),
      // The one *_kobo besides tip_kobo the server accepts from a client, and
      // it is a spending cap rather than a price — see the migration header.
      budget_kobo: Math.round(input.budgetKobo),
    },
    dropoff: {
      line1: input.dropoff.line1.trim(),
      line2: input.dropoff.line2?.trim() || null,
      label: input.dropoff.label?.trim() || null,
      lng: input.dropoff.lng,
      lat: input.dropoff.lat,
      village_id: input.dropoff.villageId ?? null,
    },
    tip_kobo: Math.round(input.tipKobo ?? 0),
    notes_for_runner: input.notesForRunner?.trim() || null,
  };
}

/**
 * Errors come back as the RPC's own raise: `message` is the code and `hint` is
 * a sentence — but the hints in these migrations are written for the next
 * engineer ("Seam 2 prices vendor orders…"), not for somebody standing in a
 * market with a phone. So the hint is kept for the console and never rendered;
 * anything without an entry in the table below gets a sentence a customer can
 * act on.
 */
export interface RpcFailure {
  code: string;
  message: string;
  hint: string | null;
}

const PLAIN_ENGLISH: Record<string, string> = {
  custom_errands_disabled: 'Custom errands are switched off right now. Try again later.',
  errand_budget_required: 'Enter the most you want your runner to spend.',
  errand_budget_too_small: 'That budget is below the smallest Errand accepts.',
  errand_budget_too_large: 'That budget is above the most Errand accepts.',
  errand_has_no_items: 'An errand is described, not itemised — put it in the description.',
  errand_description_required: 'Tell your runner what to get.',
  dropoff_line1_required: 'A runner has to be told where to knock. Add the address.',
  dropoff_point_required: 'Pick a village, or share your location, so the fee can be measured.',
  dropoff_required: 'Add where this is going.',
  // Nneka's, from `address__point` (20260912000003) — they reach an errand
  // because its dropoff is typed in rather than picked from a saved address.
  invalid_point: 'That location does not look right. Pick a village, or share your location again.',
  point_outside_service_area: 'Errand does not deliver there yet. Pick somewhere in Umunnachi.',
  not_authenticated: 'Sign in again to place this errand.',
  idempotency_key_required: 'Something went wrong sending that. Try again.',
  cash_disabled: 'Cash on delivery is switched off.',
  client_price_forbidden: 'Something went wrong sending that. Try again.',
  // Ekene's payment path, 20260912000004. The shortfall is in the raise's
  // `detail`, and the form puts the number in front of the customer itself.
  insufficient_wallet_balance: 'Your wallet is short for this one. Top it up, or pay by card.',
  wallet_payments_disabled: 'Wallet payments are switched off right now. Pay by card instead.',
  card_payments_disabled: 'Card payments are switched off right now. Pay from your wallet instead.',
  payment_failed:
    'That payment did not go through, so no errand was placed and nothing was charged.',
  invalid_amount: 'Something went wrong sending that. Try again.',
};

export function readFailure(error: unknown): RpcFailure {
  const e = record(error);
  const code = typeof e.message === 'string' ? e.message : 'unknown_error';
  const hint = typeof e.hint === 'string' && e.hint.trim() ? e.hint.trim() : null;
  const known = PLAIN_ENGLISH[code];

  if (!known && typeof console !== 'undefined') {
    console.error('[errand]', code, hint ?? '', e.details ?? '');
  }

  return {
    code,
    hint,
    message: known ?? 'We could not price that errand just now. Try again in a moment.',
  };
}

function readVillages(value: unknown): ErrandVillage[] {
  return (Array.isArray(value) ? value : [])
    .map((v) => record(v))
    .filter((v) => typeof v.id === 'string' && typeof v.name === 'string')
    .map((v) => ({ id: v.id as string, name: v.name as string, lng: n(v.lng), lat: n(v.lat) }));
}

/**
 * The villages on their own, from Nneka's `customer_villages()`
 * (`20260912000003`, and in the generated types). `customer_errand_options`
 * already returns these — this is the fallback for when that call is
 * unavailable, which is the only part of the options a form genuinely cannot
 * work without: an errand's fee is measured from a market to a point, and with
 * no village and no location permission there is no point to measure to.
 */
export async function callVillages(supabase: Client): Promise<ErrandVillage[]> {
  try {
    const { data, error } = await supabase.rpc('customer_villages');
    if (error) return [];
    return readVillages(data);
  } catch {
    return [];
  }
}

export async function callErrandOptions(supabase: Client): Promise<ErrandOptions | null> {
  // `.bind` matters: `supabase.rpc` pulled off the client loses `this` and dies
  // on the first property access inside it. The cast is only about the name not
  // being in the generated types yet.
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    fn: 'customer_errand_options',
  ) => PromiseLike<{ data: unknown; error: unknown }>;

  // Returning null rather than throwing: this is the page's opening render, and
  // whatever is wrong with the options call, the form below still works — every
  // figure on it comes from `customer_price_cart` and the server refuses
  // anything out of bounds itself.
  let data: unknown;
  let error: unknown;
  try {
    ({ data, error } = await rpc('customer_errand_options'));
  } catch {
    return null;
  }
  if (error || !data) return null;

  const o = record(data);

  return {
    enabled: o.enabled !== false,
    minBudgetKobo: n(o.min_budget_kobo, ERRAND_FALLBACK.minBudgetKobo),
    maxBudgetKobo: n(o.max_budget_kobo, ERRAND_FALLBACK.maxBudgetKobo),
    serviceFeeKobo: n(o.service_fee_kobo, ERRAND_FALLBACK.serviceFeeKobo),
    maxDescription: n(o.max_description, ERRAND_FALLBACK.maxDescription),
    villages: readVillages(o.villages),
  };
}

/**
 * Which payment methods this customer is offered, and what is in their wallet.
 * Ekene's, from `20260912000004` — read rather than re-derived, because
 * `runner.cash_enabled` and `payments.*_enabled` are operator switches and a
 * second opinion about them in the browser is how a switched-off method ends up
 * rendered. Not in the generated types yet for the same reason
 * `customer_errand_options` is not; the cast goes when types are regenerated.
 */
export async function callPaymentConfig(supabase: Client): Promise<PaymentConfig | null> {
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    fn: 'customer_payment_config',
  ) => PromiseLike<{ data: unknown; error: unknown }>;

  let data: unknown;
  let error: unknown;
  try {
    ({ data, error } = await rpc('customer_payment_config'));
  } catch {
    return null;
  }
  if (error || !data) return null;

  const c = record(data);
  return {
    walletEnabled: c.wallet_enabled !== false,
    cardEnabled: c.card_enabled !== false,
    // Cash is the one that defaults CLOSED. An unreadable config must not
    // render a payment method the platform ships switched off.
    cashEnabled: c.cash_enabled === true,
    walletBalanceKobo: n(c.wallet_balance_kobo),
    hasWallet: c.has_wallet === true,
    minTopupKobo: n(c.min_topup_kobo, PAYMENT_FALLBACK.minTopupKobo),
  };
}

export async function quoteErrand(
  supabase: Client,
  payload: Record<string, unknown>,
): Promise<ErrandQuote> {
  const { data, error } = await supabase.rpc('customer_price_cart', {
    _payload: payload as never,
  });
  if (error) throw error;

  const q = record(data);
  const breakdown = record(q.breakdown);
  return {
    deliveryFeeKobo: n(q.delivery_fee_kobo),
    serviceFeeKobo: n(q.service_fee_kobo),
    tipKobo: n(q.tip_kobo),
    totalKobo: n(q.total_kobo),
    distanceMeters: q.distance_meters == null ? null : n(q.distance_meters),
    pickupName: typeof breakdown.pickup_name === 'string' ? breakdown.pickup_name : null,
  };
}

export async function placeErrand(
  supabase: Client,
  payload: Record<string, unknown>,
  idempotencyKey: string,
  method: PaymentMethod,
): Promise<PlacedErrand> {
  const { data, error } = await supabase.rpc('place_order', {
    _payload: { ...payload, payment_method: method, idempotency_key: idempotencyKey } as never,
  });
  if (error) throw error;

  const p = record(data);
  const payment = record(p.payment);
  return {
    orderId: String(p.order_id ?? ''),
    ref: String(p.ref ?? ''),
    status: String(p.status ?? ''),
    totalKobo: n(p.total_kobo),
    paymentState: typeof payment.state === 'string' ? payment.state : null,
    authorizationUrl:
      typeof payment.authorization_url === 'string' ? payment.authorization_url : null,
  };
}
