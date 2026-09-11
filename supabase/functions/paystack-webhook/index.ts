/**
 * paystack-webhook — Paystack events for subscriptions (P1; billing-verify on
 * return is the P0 path, and billing_apply_payment is idempotent so both may run).
 *
 *   POST /functions/v1/paystack-webhook   (raw JSON, header x-paystack-signature)
 *     charge.success with metadata.kind = 'subscription' → billing_apply_payment
 *     charge.failed  with a pending subscription_payments row → mark failed
 *     anything else → 200 { ok: true, ignored }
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
