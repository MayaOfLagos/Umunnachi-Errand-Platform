'use server';

/**
 * The only way Today, the offer takeover and the active delivery write
 * anything. Every mutation runs through `runnerAction` onto the contract RPCs
 * (`03-CONTRACT.md` §2), which audit themselves — see `lib/actions.ts` for what
 * the wrapper does before and after the handler runs.
 */
import { z } from 'zod';
import { runnerAction, unwrap } from '@/lib/actions';

// -- Today: go online / offline ----------------------------------------------

const statusSchema = z.object({ status: z.enum(['online', 'offline']) });

export const setStatus = runnerAction(
  'today.set_status',
  async (sb, input: z.infer<typeof statusSchema>) =>
    unwrap(await sb.rpc('runner_set_status', { _status: input.status })),
  { schema: statusSchema, revalidate: ['/'] },
);

// -- Offer takeover -----------------------------------------------------------

const respondSchema = z.object({
  offerId: z.string().uuid(),
  action: z.enum(['accept', 'decline']),
  /**
   * Why, when the rider said. The vocabulary is checked again by the RPC —
   * it lands in the rider's acceptance rate, so it is not a field the client
   * gets to put anything in. A decline with a reason inside five seconds does
   * not count against that rate; a timeout still does (design §5.4).
   */
  reason: z
    .enum([
      'too_far',
      'unsafe_area',
      'vehicle_problem',
      'load_too_big',
      'wrong_direction',
      'taking_a_break',
      'other',
    ])
    .nullish(),
});

export const respondToOffer = runnerAction(
  'offer.respond',
  async (sb, input: z.infer<typeof respondSchema>) =>
    unwrap(
      await sb.rpc('runner_respond_to_offer', {
        _offer_id: input.offerId,
        _action: input.action,
        // `?? null` only typechecked while the committed db-types still predated
        // 20260911000006 and had no `_reason` in `Args` at all. Regenerating
        // after 000007 gave it the real signature, `_reason?: string`, which
        // `null` does not satisfy. Runtime behaviour is unchanged either way:
        // `undefined` omits the key and the function's own `default null`
        // applies. Not my slice; one character, logged in 08-FINDINGS. — Uche
        _reason: input.reason ?? undefined,
      }),
    ),
  { schema: respondSchema, revalidate: ['/', '/offer'] },
);

// -- Active delivery: the step machine ----------------------------------------

/**
 * True when a thrown Postgrest error is the RPC's own raise for this code —
 * matched on the raw message before `runnerAction` translates it to English,
 * so this cannot drift out of step with copy changes in `RAISE_MESSAGES`.
 */
function raisedCode(e: unknown, code: string): boolean {
  const message = (e as { message?: unknown } | null)?.message;
  return typeof message === 'string' && new RegExp(code, 'i').test(message);
}

const pickupSchema = z.object({
  orderId: z.string().uuid(),
  code: z.string().trim().min(1, 'Enter the code the stall gave you.'),
});

export const confirmPickup = runnerAction(
  'delivery.confirm_pickup',
  async (sb, input: z.infer<typeof pickupSchema>) => {
    const { data, error } = await sb.rpc('runner_confirm_pickup', {
      _order_id: input.orderId,
      _code: input.code,
    });
    if (error) {
      // The rejection above rolled back anything runner_confirm_pickup tried
      // to audit itself (08-FINDINGS.md, Obiora 11:10) — this is the only
      // place a wrong code ever reaches runner_audit_log. Best-effort: never
      // let a logging hiccup hide the real error from the rider.
      if (raisedCode(error, 'wrong_pickup_code')) {
        try {
          await sb.rpc('runner_log_event', {
            _action: 'pickup.wrong_code',
            _meta: { order_id: input.orderId },
          });
        } catch {
          // best-effort — see the comment above.
        }
      }
      throw error;
    }
    return data;
  },
  { schema: pickupSchema, revalidate: ['/delivery', '/'] },
);

const deliverySchema = z.object({
  orderId: z.string().uuid(),
  otp: z.string().trim().optional(),
  photoPath: z.string().trim().min(1).optional(),
});

export const confirmDelivery = runnerAction(
  'delivery.confirm_delivery',
  async (sb, input: z.infer<typeof deliverySchema>) => {
    const { data, error } = await sb.rpc('runner_confirm_delivery', {
      _order_id: input.orderId,
      ...(input.otp ? { _otp: input.otp } : {}),
      ...(input.photoPath ? { _photo_path: input.photoPath } : {}),
    });
    if (error) {
      if (raisedCode(error, 'wrong_otp')) {
        try {
          await sb.rpc('runner_log_event', {
            _action: 'delivery.wrong_otp',
            _meta: { order_id: input.orderId },
          });
        } catch {
          // best-effort — see the comment above.
        }
      }
      throw error;
    }
    return data;
  },
  { schema: deliverySchema, revalidate: ['/delivery', '/', '/trips', '/wallet'] },
);

const reportSchema = z.object({
  orderId: z.string().uuid(),
  note: z.string().trim().min(3, 'Say what happened.').max(500),
});

export const reportProblem = runnerAction(
  'delivery.report_problem',
  async (sb, input: z.infer<typeof reportSchema>) =>
    unwrap(await sb.rpc('runner_report_problem', { _order_id: input.orderId, _note: input.note })),
  { schema: reportSchema, revalidate: ['/delivery', '/'] },
);

/**
 * The one client-detected event with no RPC rejection behind it: a browser
 * permission denial has nothing to throw against. `<LocationPinger>` calls
 * this once per online session, the first time the rider says no.
 */
const locationDeniedSchema = z.object({ action: z.literal('shift.location_denied') });

export const logRunnerEvent = runnerAction(
  'runner.log_event',
  async (sb, input: z.infer<typeof locationDeniedSchema>) =>
    unwrap(await sb.rpc('runner_log_event', { _action: input.action, _meta: {} })),
  { schema: locationDeniedSchema },
);

// -- Errand: what the rider spent on the goods ---------------------------------

const errandSpendSchema = z.object({
  orderId: z.string().uuid(),
  /** Kobo. Whole naira in the UI; the RPC refuses above the customer's budget. */
  spentKobo: z.number().int().min(0),
  receiptPath: z.string().min(1),
});

/**
 * Records what the rider actually paid at the shop, with the receipt.
 *
 * Its own step rather than an argument to confirmDelivery: adding a parameter
 * to `runner_confirm_delivery` would create a Postgres overload rather than
 * replace it, and it matches what the rider is really doing — pay at the
 * counter, then ride to the customer.
 *
 * The amount is what gets paid back into their wallet at delivery, so it is
 * checked server-side against the budget and cannot be recorded twice.
 */
export const recordErrandSpend = runnerAction(
  'errand.record_spend',
  async (sb, input: z.infer<typeof errandSpendSchema>) =>
    unwrap(
      await sb.rpc('runner_record_errand_spend', {
        _order_id: input.orderId,
        _spent_kobo: input.spentKobo,
        _receipt_path: input.receiptPath,
      }),
    ),
  { schema: errandSpendSchema, revalidate: ['/delivery', '/'] },
);
