/**
 * payments-verify — the return-from-Paystack path for a customer payment (P0).
 *
 *   POST /functions/v1/payments-verify { reference }
 *     → { configured: true, applied, status, state, order_id?, order_ref?,
 *         order_status?, order_moved?, balance_kobo?, gateway_response }
 *     → { configured: false }
 *
 * The webhook is the path that always fires; this is the path that fires while
 * the customer is still looking at the screen. Both end in the same call —
 * `payments_apply_paystack` — which takes the intent row `for update` and
 * short-circuits on an already-captured one, so whichever arrives second writes
 * nothing. That is the whole reason there is one apply function and not two.
 *
 * Auth: the customer whose intent it is. Which customer that is comes from the
 * RECORDED INTENT, never from the request, so passing somebody else's reference
 * gets a 403 rather than a look at their payment. Service role and admins may
 * verify any reference.
 */
import { handle, json, readJson, HttpError } from '../_shared/http.ts';
import { adminClient, requireCaller, resolveCaller } from '../_shared/auth.ts';
import { paystack, paystackConfigured } from '../_shared/paystack.ts';

interface Verified {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  paid_at: string | null;
  channel?: string;
  gateway_response?: string;
  metadata?: Record<string, unknown> | string;
  customer?: { email?: string };
}

Deno.serve(
  handle(async (req) => {
    if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed');
    const caller = requireCaller(await resolveCaller(req));
    const body = await readJson<{ reference?: string }>(req);
    const reference = String(body.reference ?? '').trim();
    if (!reference || reference.length > 100) throw new HttpError(400, 'reference_required');

    const sb = adminClient();
    const { data: row } = await sb
      .from('payment_intents')
      .select('id, user_id, order_id, amount_minor, status, purpose')
      .eq('provider', 'paystack')
      .eq('external_ref', reference)
      .maybeSingle();
    const intent = row as {
      id: string;
      user_id: string;
      order_id: string | null;
      amount_minor: number;
      status: string;
      purpose: string;
    } | null;

    // An unknown reference and somebody else's reference answer the same way.
    // Telling the two apart is how a reference becomes an oracle for guessing at
    // other people's payments.
    const mayRead =
      caller.kind === 'service' ||
      (caller.kind === 'user' && (caller.isAdmin || intent?.user_id === caller.userId));
    if (!intent || !mayRead)
      throw new HttpError(404, 'reference_not_found', 'We have no record of that payment.');

    if (!paystackConfigured()) return json({ configured: false });

    const v = await paystack<Verified>(`/transaction/verify/${encodeURIComponent(reference)}`);
    if (!v.ok)
      throw new HttpError(
        v.status === 404 ? 404 : 502,
        v.status === 404 ? 'reference_not_found' : 'paystack_error',
        v.body.message,
      );
    const tx = v.body.data;

    // 'ongoing' and 'pending' mean the customer has not finished. Recording
    // either as a failure would close a payment that is still being made.
    if (tx.status === 'ongoing' || tx.status === 'pending') {
      return json({
        configured: true,
        applied: false,
        status: tx.status,
        state: 'pending',
        gateway_response: tx.gateway_response ?? null,
      });
    }

    const { data: applied, error } = await sb.rpc('payments_apply_paystack', {
      _reference: reference,
      _amount_kobo: tx.amount,
      _status: tx.status === 'success' ? 'success' : tx.status,
      _paid_at: tx.paid_at ?? new Date().toISOString(),
      _raw: {
        provider: 'paystack',
        via: 'payments-verify',
        channel: tx.channel ?? null,
        currency: tx.currency,
        gateway_response: tx.gateway_response ?? null,
        customer_email: tx.customer?.email ?? null,
      },
    });
    if (error) throw new HttpError(500, 'apply_failed', error.message);

    const state = applied as Record<string, unknown> | null;
    return json({
      configured: true,
      applied: Boolean(state?.applied),
      status: tx.status,
      state,
      gateway_response: tx.gateway_response ?? null,
    });
  }),
);
