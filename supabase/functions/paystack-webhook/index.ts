/**
 * paystack-webhook — every Paystack event Errand cares about, on ONE signed
 * endpoint (P1; the *-verify functions on return are the P0 paths, and both
 * apply functions are idempotent so all of them may run for one payment).
 *
 *   POST /functions/v1/paystack-webhook   (raw JSON, header x-paystack-signature)
 *     charge.* for a CUSTOMER payment  → payments_apply_paystack   (Ekene)
 *         metadata.kind 'order_payment' | 'wallet_topup', or a reference
 *         beginning ord_ / tup_, which only pay__reference ever mints
 *     charge.success with metadata.kind = 'subscription' → billing_apply_payment
 *     charge.failed  with a pending subscription_payments row → mark failed
 *     anything else → 200 { ok: true, ignored }
 *
 * ONE WEBHOOK, NOT TWO. Customer order payments and wallet top-ups were added
 * here rather than behind a second url on purpose: a second endpoint means a
 * second signature secret, a second thing to set in the Paystack dashboard and
 * a second implementation of "do not apply this twice". Routing by
 * metadata.kind costs one branch.
 *
 * PAYSTACK RETRIES. It retries on a non-2xx and on a timeout, and it retries a
 * delivery it has already made. Neither apply function cares: each takes its own
 * row `for update` and short-circuits when the payment is already applied, so a
 * replayed delivery writes nothing and still answers 200.
 *
 * Deploy with --no-verify-jwt (Paystack sends no Supabase JWT). The signature
 * is HMAC-SHA512 of the raw body with PAYSTACK_WEBHOOK_SECRET (or, as Paystack
 * does by default, PAYSTACK_SECRET_KEY). Without either secret the function
 * answers 503 { configured: false } and processes nothing.
 * Dashboard: Paystack → Settings → API Keys & Webhooks → Webhook URL =
 * https://<ref>.supabase.co/functions/v1/paystack-webhook
 */
import { handle, json, HttpError } from '../_shared/http.ts';
import { adminClient } from '../_shared/auth.ts';
import { verifyPaystackSignature } from '../_shared/paystack.ts';

interface ChargeEvent {
  event: string;
  data: {
    reference: string;
    amount: number;
    currency?: string;
    status?: string;
    paid_at?: string | null;
    channel?: string;
    gateway_response?: string;
    metadata?:
      | {
          kind?: string;
          audience?: string;
          vendor_id?: string;
          runner_id?: string;
          plan_id?: string;
        }
      | string;
    customer?: { email?: string };
  };
}

Deno.serve(
  handle(async (req) => {
    if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed');
    const secret =
      Deno.env.get('PAYSTACK_WEBHOOK_SECRET')?.trim() ||
      Deno.env.get('PAYSTACK_SECRET_KEY')?.trim() ||
      null;
    if (!secret) return json({ configured: false, error: 'not_configured' }, 503);

    const raw = await req.text();
    const signature = req.headers.get('x-paystack-signature');
    if (!(await verifyPaystackSignature(raw, signature, secret)))
      throw new HttpError(401, 'bad_signature');

    let event: ChargeEvent;
    try {
      event = JSON.parse(raw) as ChargeEvent;
    } catch {
      throw new HttpError(400, 'invalid_json');
    }
    const data = event.data ?? ({} as ChargeEvent['data']);
    const meta =
      typeof data.metadata === 'string'
        ? (JSON.parse(data.metadata) as ChargeEvent['data']['metadata'])
        : data.metadata;
    const m = (meta ?? {}) as {
      kind?: string;
      audience?: string;
      vendor_id?: string;
      runner_id?: string;
      plan_id?: string;
    };
    const sb = adminClient();

    // ---------------------------------------------------------------------
    // A CUSTOMER payment: an order, or a wallet top-up (20260912000004).
    // ---------------------------------------------------------------------
    // Routed on the metadata we sent, with the reference prefix as a fallback
    // because Paystack does not always echo metadata back on every event type
    // and the prefixes are minted by `pay__reference`, not by the caller.
    // An unknown reference is not an error: payments_apply_paystack answers
    // { applied: false, reason: 'unknown_reference' } and we still return 200,
    // because a 500 here only buys another delivery of the same unknown event.
    const isCustomerPayment =
      m.kind === 'order_payment' ||
      m.kind === 'wallet_topup' ||
      /^(ord|tup)_/.test(data.reference ?? '');

    if (isCustomerPayment && data.reference && event.event?.startsWith('charge.')) {
      const succeeded = event.event === 'charge.success' && (data.status ?? 'success') === 'success';
      const { data: state, error } = await sb.rpc('payments_apply_paystack', {
        _reference: data.reference,
        _amount_kobo: data.amount ?? null,
        _status: succeeded ? 'success' : (data.status ?? 'failed'),
        _paid_at: data.paid_at ?? new Date().toISOString(),
        _raw: {
          provider: 'paystack',
          via: 'paystack-webhook',
          event: event.event,
          channel: data.channel ?? null,
          currency: data.currency ?? 'NGN',
          gateway_response: data.gateway_response ?? null,
          customer_email: data.customer?.email ?? null,
          signature_hash: signature,
        },
      });
      if (error) {
        console.error('[paystack-webhook] customer apply failed:', error.message);
        return json({ ok: false, error: 'apply_failed', message: error.message }, 500);
      }
      const s = (state ?? {}) as { applied?: boolean; already_captured?: boolean; order_moved?: boolean };
      return json({
        ok: true,
        kind: 'customer_payment',
        applied: Boolean(s.applied),
        replayed: Boolean(s.already_captured),
        order_moved: Boolean(s.order_moved),
        reference: data.reference,
      });
    }

    // A runner subscription arrives on the same event with `runner_id` in the
    // metadata instead of `vendor_id` (20260911000004). Exactly one of them is set.
    if (
      event.event === 'charge.success' &&
      m.kind === 'subscription' &&
      (m.vendor_id || m.runner_id) &&
      m.plan_id &&
      data.reference
    ) {
      const { data: state, error } = await sb.rpc('billing_apply_payment', {
        _reference: data.reference,
        _vendor_id: m.vendor_id ?? null,
        _runner_id: m.runner_id ?? null,
        _plan_id: m.plan_id,
        _amount_kobo: data.amount,
        _paid_at: data.paid_at ?? new Date().toISOString(),
        _raw: {
          provider: 'paystack',
          channel: data.channel ?? null,
          currency: data.currency ?? 'NGN',
          gateway_response: data.gateway_response ?? null,
          customer_email: data.customer?.email ?? null,
          via: 'paystack-webhook',
          event: event.event,
        },
      });
      if (error) {
        console.error('[paystack-webhook] apply failed:', error.message);
        return json({ ok: false, error: 'apply_failed', message: error.message }, 500);
      }
      return json({
        ok: true,
        applied: Boolean((state as { applied?: boolean } | null)?.applied),
        reference: data.reference,
      });
    }

    if (event.event === 'charge.failed' && data.reference) {
      await sb
        .from('subscription_payments')
        .update({
          status: 'failed',
          raw: {
            event: event.event,
            gateway_response: data.gateway_response ?? null,
            failed_at: new Date().toISOString(),
          },
        })
        .eq('provider_ref', data.reference)
        .eq('status', 'pending');
      return json({ ok: true, marked: 'failed', reference: data.reference });
    }

    return json({ ok: true, ignored: event.event ?? 'unknown' });
  }),
);
