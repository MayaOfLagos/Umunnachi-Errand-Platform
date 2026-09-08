/**
 * billing-checkout — start a Paystack transaction for a subscription plan.
 *
 *   POST /functions/v1/billing-checkout { plan_id, callback_url? [, vendor_id] }
 *     → { configured: true, authorization_url, access_code, reference, amount_kobo, plan: { id, code, name } }
 *     → { configured: true, free: true, state }   for a ₦0 plan (applied at once, no redirect)
 *     → { configured: false }                     when PAYSTACK_SECRET_KEY is not set
 *
 * A `pending` subscription_payments row records the attempt; billing-verify
 * (return URL) or paystack-webhook completes it through billing_apply_payment.
 * Auth: vendor owner JWT (or service role / admin with vendor_id).
 */
import { handle, json, readJson, HttpError } from '../_shared/http.ts';
import { adminClient, requireCaller, requireVendor, resolveCaller, vendorAudit } from '../_shared/auth.ts';
import { paystack, paystackConfigured } from '../_shared/paystack.ts';

interface Plan { id: string; code: string; name: string; price_kobo: number; interval: string; is_active: boolean }

Deno.serve(handle(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed');
  const caller = requireCaller(await resolveCaller(req));
  const body = await readJson<{ plan_id?: string; callback_url?: string; vendor_id?: string }>(req);
  if (!body.plan_id) throw new HttpError(400, 'plan_id_required');
  const vendorId = await requireVendor(caller, body.vendor_id ?? null);

  const sb = adminClient();
  const { data: plan } = await sb.from('subscription_plans').select('id, code, name, price_kobo, interval, is_active').eq('id', body.plan_id).maybeSingle();
  if (!plan || !(plan as Plan).is_active) throw new HttpError(404, 'plan_not_found', 'That plan is not available.');
  const p = plan as Plan;

  if (p.price_kobo === 0) {
    const reference = `free:${vendorId}:${Date.now()}`;
    const { data: state, error } = await sb.rpc('billing_apply_payment', {
      _reference: reference, _vendor_id: vendorId, _plan_id: p.id, _amount_kobo: 0,
      _paid_at: new Date().toISOString(), _raw: { provider: 'internal', kind: 'free_plan' },
    });
    if (error) throw new HttpError(500, 'apply_failed', error.message);
    return json({ configured: paystackConfigured(), free: true, reference, state });
  }

  if (!paystackConfigured()) return json({ configured: false });

  const { data: vendor } = await sb.from('vendors').select('name, slug, owner_id').eq('id', vendorId).single();
  let email: string | null = caller.kind === 'user' ? caller.email : null;
  if (!email && vendor) {
    const { data: owner } = await sb.auth.admin.getUserById((vendor as { owner_id: string }).owner_id);
    email = owner?.user?.email ?? null;
  }
  // A vendor signs in by phone; any email we hold is optional and unverified, and
  // may sit on a placeholder domain (our own demo data uses one). Paystack rejects
  // addresses it considers undeliverable and the whole checkout fails, so fall back
  // to an address on a domain we own whenever the one we hold is not plausibly real.
  // Reserved/never-resolvable TLDs per RFC 2606 and RFC 6761, plus our demo domain.
  const UNUSABLE_TLDS = ['test', 'example', 'invalid', 'localhost', 'local', 'demo', 'internal'];
  const usableEmail = (value: string | null): boolean => {
    if (!value) return false;
    const at = value.lastIndexOf('@');
    if (at < 1 || at === value.length - 1) return false;
    const domain = value.slice(at + 1).toLowerCase();
    if (!domain.includes('.') || domain.endsWith('.')) return false;
    const tld = domain.slice(domain.lastIndexOf('.') + 1);
    return !UNUSABLE_TLDS.includes(tld);
  };
  if (!usableEmail(email)) email = `vendor-${vendorId.slice(0, 8)}@errand.ng`;

  const reference = `sub_${vendorId.slice(0, 8)}_${p.code}_${Date.now()}`.replace(/[^A-Za-z0-9._=-]/g, '-');
  const init = await paystack<{ authorization_url: string; access_code: string; reference: string }>('/transaction/initialize', {
    method: 'POST',
    body: {
      email,
      amount: p.price_kobo,
      currency: 'NGN',
      reference,
      callback_url: body.callback_url,
      metadata: { kind: 'subscription', vendor_id: vendorId, plan_id: p.id, plan_code: p.code, vendor_name: (vendor as { name: string } | null)?.name ?? null },
    },
  });
  if (!init.ok) throw new HttpError(502, 'paystack_error', init.body.message || 'Paystack could not start the payment.', { paystack_status: init.status });

  const { error: insErr } = await sb.from('subscription_payments').insert({
    vendor_id: vendorId, plan_id: p.id, amount_kobo: p.price_kobo, provider: 'paystack', provider_ref: reference,
    status: 'pending', raw: { access_code: init.body.data.access_code, initialized_at: new Date().toISOString(), email },
  });
  if (insErr) console.error('[billing-checkout] pending row insert failed:', insErr.message);

  await vendorAudit(vendorId, caller.kind === 'user' ? caller.userId : null, 'subscription.checkout_started',
    { type: 'subscription_plan', id: p.id }, { plan_code: p.code, amount_kobo: p.price_kobo, reference }, req);

  return json({
    configured: true,
    authorization_url: init.body.data.authorization_url,
    access_code: init.body.data.access_code,
    reference,
    amount_kobo: p.price_kobo,
    plan: { id: p.id, code: p.code, name: p.name },
  });
}));
