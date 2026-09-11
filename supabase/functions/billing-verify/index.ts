/**
 * billing-verify — the return-from-Paystack path (P0). Verifies a reference
 * with Paystack and applies it through billing_apply_payment (idempotent, so
 * the webhook and this path can both run).
 *
 *   POST /functions/v1/billing-verify { reference }
 *     → { configured: true, applied: bool, status: 'success' | 'failed' | 'abandoned' | …, gateway_response, state }
 *     → { configured: false }
 *
 * Auth: the owner of whichever party the reference belongs to, read from the
 * payment row and cross-checked against Paystack's metadata; service role /
 * admin may verify any. A runner subscription and a vendor subscription take the
 * same path -- `metadata.audience` (20260911000004) says which.
 */
import { handle, json, readJson, HttpError } from '../_shared/http.ts';
import {
  adminClient,
  requireCaller,
  requireRunner,
  requireVendor,
  resolveCaller,
} from '../_shared/auth.ts';
import { paystack, paystackConfigured } from '../_shared/paystack.ts';

interface Verified {
  status: string;
  reference: string;
  amount: number;
  currency: string;
  paid_at: string | null;
  channel?: string;
  gateway_response?: string;
  metadata?:
    | {
        kind?: string;
        audience?: string;
        vendor_id?: string;
        runner_id?: string;
        plan_id?: string;
        plan_code?: string;
      }
    | string;
  customer?: { email?: string };
}

Deno.serve(
  handle(async (req) => {
    if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed');
    const caller = requireCaller(await resolveCaller(req));
    const body = await readJson<{ reference?: string; vendor_id?: string; runner_id?: string }>(
      req,
    );
    const reference = String(body.reference ?? '').trim();
    if (!reference || reference.length > 100) throw new HttpError(400, 'reference_required');
    if (!paystackConfigured()) return json({ configured: false });

    const sb = adminClient();
    const { data: known } = await sb
      .from('subscription_payments')
      .select('vendor_id, runner_id, plan_id, status')
      .eq('provider_ref', reference)
      .maybeSingle();
    const row = known as { vendor_id: string | null; runner_id: string | null } | null;
    // Which party this reference is about comes from the recorded attempt, so a
    // caller cannot re-point somebody else's payment by passing an id.
    const isRunner = Boolean(row?.runner_id ?? (body.runner_id && !body.vendor_id));
    const vendorId = isRunner
      ? null
      : await requireVendor(caller, body.vendor_id ?? row?.vendor_id ?? null);
    const runnerId = isRunner
      ? await requireRunner(caller, body.runner_id ?? row?.runner_id ?? null)
      : null;
    if (row && (row.vendor_id ?? null) !== (vendorId ?? null))
      throw new HttpError(403, 'forbidden');
    if (row && (row.runner_id ?? null) !== (runnerId ?? null))
      throw new HttpError(403, 'forbidden');

    const v = await paystack<Verified>(`/transaction/verify/${encodeURIComponent(reference)}`);
    if (!v.ok)
      throw new HttpError(
        v.status === 404 ? 404 : 502,
        v.status === 404 ? 'reference_not_found' : 'paystack_error',
        v.body.message,
      );
    const tx = v.body.data;
    const meta =
      typeof tx.metadata === 'string'
        ? (JSON.parse(tx.metadata) as Verified['metadata'])
        : tx.metadata;
    const m = (meta ?? {}) as {
      kind?: string;
      audience?: string;
      vendor_id?: string;
      runner_id?: string;
      plan_id?: string;
    };

    if (tx.status !== 'success') {
      if (
        known &&
        (known as { status: string }).status === 'pending' &&
        tx.status !== 'ongoing' &&
        tx.status !== 'pending'
      ) {
        await sb
          .from('subscription_payments')
          .update({
            status: 'failed',
            raw: { verified: tx, verified_at: new Date().toISOString() },
          })
          .eq('provider_ref', reference)
          .eq('status', 'pending');
      }
      return json({
        configured: true,
        applied: false,
        status: tx.status,
        gateway_response: tx.gateway_response ?? null,
      });
    }
    if (m.kind !== 'subscription' || !m.plan_id || !(m.vendor_id || m.runner_id))
      throw new HttpError(400, 'not_a_subscription_payment');
    if ((m.vendor_id ?? null) !== (vendorId ?? null)) throw new HttpError(403, 'forbidden');
    if ((m.runner_id ?? null) !== (runnerId ?? null)) throw new HttpError(403, 'forbidden');

    const { data: state, error } = await sb.rpc('billing_apply_payment', {
      _reference: reference,
      _vendor_id: m.vendor_id ?? null,
      _runner_id: m.runner_id ?? null,
      _plan_id: m.plan_id,
      _amount_kobo: tx.amount,
      _paid_at: tx.paid_at ?? new Date().toISOString(),
      _raw: {
        provider: 'paystack',
        channel: tx.channel ?? null,
        currency: tx.currency,
        gateway_response: tx.gateway_response ?? null,
        customer_email: tx.customer?.email ?? null,
        via: 'billing-verify',
      },
    });
    if (error) throw new HttpError(500, 'apply_failed', error.message);
    const applied = Boolean((state as { applied?: boolean } | null)?.applied);
    return json({
      configured: true,
      applied,
      status: 'success',
      gateway_response: tx.gateway_response ?? null,
      state,
    });
  }),
);
