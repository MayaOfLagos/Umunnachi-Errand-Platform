/**
 * payments-checkout — the customer's side of Paystack: place an order and pay
 * for it, or fund a wallet.
 *
 *   POST /functions/v1/payments-checkout
 *     { kind: 'order', payload: <place_order payload>, callback_url? }
 *       → { configured, kind: 'order', order: <place_order response> }
 *         where order.payment.authorization_url is filled in for a card or
 *         transfer, and null for wallet or cash because there is nowhere to go.
 *
 *     { kind: 'resume', order_id, callback_url? }
 *       → { configured, kind: 'resume', resume: { resumable, state,
 *           authorization_url, reference, intent_id, … } }
 *         Finishes an order already sitting at `created` — see
 *         `customer_resume_payment` (20260912000010).
 *
 *     { kind: 'wallet_topup', amount_kobo, idempotency_key, callback_url? }
 *       → { configured, kind: 'wallet_topup', topup: { intent_id, reference,
 *           amount_kobo, state, authorization_url } }
 *         Refused with `below_minimum_topup`, `card_payments_disabled`,
 *         `topup_key_reused` or — owner answer F9 — `wallet_rate_limited`,
 *         which carries the window and when it frees up.
 *
 *     → { configured: false } when PAYSTACK_SECRET_KEY is not set for this
 *       function, and the payment needed Paystack. A wallet order still works.
 *
 * WHY THIS FUNCTION EXISTS AT ALL. The contract's `place_order` response
 * carries `payment.authorization_url`, and a Paystack url can only be had by
 * POSTing to /transaction/initialize. The database cannot make that call:
 * `pg_net` is asynchronous, so no response comes back inside the transaction,
 * and the `http` extension would mean the Paystack secret living in the
 * database, which non-negotiable #1 forbids. So the database mints the intent
 * and the reference, and this function makes the one HTTP call and hands the
 * url back through `pay__attach_checkout_url`.
 *
 * WHY NOT A FOURTH PAYSTACK FUNCTION INSTEAD OF A FOURTH AND A FIFTH.
 * `billing-checkout` and `billing-verify` are hard-wired to subscription_plans
 * and subscription_payments — the plan's audience decides the party, the money
 * lands on a subscription, and `billing_apply_payment` is the only thing they
 * call. Bolting customer orders onto them would make one function that does two
 * unrelated jobs and shares no code but the HTTP call. What is NOT duplicated
 * is the webhook: `paystack-webhook` stays the single signed endpoint and now
 * routes by `metadata.kind`, because a second webhook url is a second signature
 * secret, a second thing to configure in the Paystack dashboard, and a second
 * way to be paid twice.
 *
 * ERRAND NEVER SEES A CARD NUMBER. Paystack's hosted checkout takes the card.
 * Nothing here accepts, stores or forwards one.
 *
 * Auth: the signed-in customer. `place_order` and `customer_start_topup` are
 * called with the CALLER'S OWN token, never the service key, so `auth.uid()`
 * inside them is the customer and RLS applies. The service role is used only to
 * read back the intent we just created and to attach the url to it.
 */
import { handle, json, readJson, HttpError } from '../_shared/http.ts';
import { adminClient, requireCaller, resolveCaller, userClient } from '../_shared/auth.ts';
import { paystack, paystackConfigured } from '../_shared/paystack.ts';

interface PaymentBlock {
  state?: string;
  method?: string;
  reference?: string | null;
  intent_id?: string | null;
  authorization_url?: string | null;
}

interface PlacedOrder {
  order_id: string;
  ref: string;
  status: string;
  total_kobo: number;
  payment?: PaymentBlock;
  [k: string]: unknown;
}

interface Intent {
  id: string;
  external_ref: string;
  amount_minor: number;
  status: string;
  purpose: string;
  hosted_checkout_url: string | null;
  raw_metadata: Record<string, unknown> | null;
}

/**
 * A Postgres error from an RPC is not a 500 — `insufficient_wallet_balance`,
 * `below_minimum_basket` and `vendor_not_open` are all things the customer can
 * act on, and the DETAIL carries the number they need ("short by 124000 kobo").
 * Anything unrecognised keeps its message and becomes a 400 rather than being
 * flattened into "something went wrong".
 */
function rpcError(error: {
  message?: string;
  details?: string;
  hint?: string;
  code?: string;
}): never {
  const code = (error.message ?? 'rpc_failed').trim();
  throw new HttpError(code === 'not_authenticated' ? 401 : 400, code, error.hint ?? code, {
    detail: error.details ?? null,
    pg_code: error.code ?? null,
  });
}

Deno.serve(
  handle(async (req) => {
    if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed');
    const caller = requireCaller(await resolveCaller(req));
    if (caller.kind !== 'user')
      throw new HttpError(
        403,
        'customer_only',
        'This function acts for the signed-in customer, so it cannot be called with the service key.',
      );

    const body = await readJson<{
      kind?: string;
      payload?: Record<string, unknown>;
      amount_kobo?: number;
      idempotency_key?: string;
      order_id?: string;
      callback_url?: string;
    }>(req);

    const kind = String(body.kind ?? 'order');
    if (kind !== 'order' && kind !== 'wallet_topup' && kind !== 'resume')
      throw new HttpError(400, 'bad_kind', "kind must be 'order', 'resume' or 'wallet_topup'.");

    const asUser = userClient(req);
    const sb = adminClient();

    // A callback_url is where Paystack returns the customer. It must be one of
    // ours: an attacker-supplied one would send somebody who has just paid to a
    // page we do not control, carrying their reference in the query string.
    const callbackUrl = safeCallback(body.callback_url, req);

    // ------------------------------------------------------------------ order
    if (kind === 'order') {
      if (!body.payload || typeof body.payload !== 'object')
        throw new HttpError(400, 'payload_required', 'Send the place_order payload as `payload`.');

      const { data, error } = await asUser.rpc('place_order', { _payload: body.payload });
      if (error) rpcError(error);
      const order = data as PlacedOrder;
      const payment = order.payment ?? {};

      // Wallet and cash settled inside place_order's transaction; the order is
      // already with the vendor and there is nothing to redirect to.
      if (payment.state !== 'redirect' || !payment.intent_id) {
        return json({ configured: paystackConfigured(), kind: 'order', order });
      }

      const url = await checkoutUrlFor(sb, payment.intent_id as string, {
        email: caller.email,
        userId: caller.userId,
        callbackUrl,
        metadata: {
          kind: 'order_payment',
          order_id: order.order_id,
          order_ref: order.ref,
          customer_id: caller.userId,
          intent_id: payment.intent_id,
        },
      });
      if (!url.configured) return json({ configured: false, kind: 'order', order });

      return json({
        configured: true,
        kind: 'order',
        order: { ...order, payment: { ...payment, authorization_url: url.authorization_url } },
      });
    }

    // ----------------------------------------------------------------- resume
    // Finishing an order that is already sitting at `created`. The customer's
    // browser threw away the idempotency key the moment they navigated, so
    // `place_order` cannot be replayed — `customer_resume_payment` reads the
    // order and its intents and answers with the live checkout url, or mints
    // the next attempt for the call below to initialise.
    if (kind === 'resume') {
      if (!body.order_id) throw new HttpError(400, 'order_id_required');
      const { data, error } = await asUser.rpc('customer_resume_payment', {
        _order_id: body.order_id,
      });
      if (error) rpcError(error);
      const resume = data as {
        resumable: boolean;
        state: string;
        intent_id?: string;
        reference?: string;
        authorization_url?: string | null;
        order_id: string;
        ref: string;
        reason?: string;
      };
      if (!resume.resumable || !resume.intent_id) {
        return json({ configured: paystackConfigured(), kind: 'resume', resume });
      }

      const url = await checkoutUrlFor(sb, resume.intent_id, {
        email: caller.email,
        userId: caller.userId,
        callbackUrl,
        metadata: {
          kind: 'order_payment',
          order_id: resume.order_id,
          order_ref: resume.ref,
          customer_id: caller.userId,
          intent_id: resume.intent_id,
        },
      });
      if (!url.configured) return json({ configured: false, kind: 'resume', resume });

      return json({
        configured: true,
        kind: 'resume',
        resume: { ...resume, state: 'redirect', authorization_url: url.authorization_url },
      });
    }

    // ------------------------------------------------------------ wallet topup
    const amount = Number(body.amount_kobo);
    if (!Number.isInteger(amount) || amount <= 0)
      throw new HttpError(
        400,
        'invalid_amount',
        'amount_kobo must be a whole number of kobo above zero.',
      );
    const idem = String(body.idempotency_key ?? '').trim();
    if (!idem)
      throw new HttpError(
        400,
        'idempotency_key_required',
        'Send one key per top-up attempt and resend it on every retry.',
      );

    // Called with the CALLER'S token, so `wallet__rate_check` inside it counts
    // this customer's own top-ups. Owner answer F9 (2026-09-19): five in ten
    // minutes, admin-set. It refuses with `wallet_rate_limited`, whose HINT is
    // the sentence to show and whose DETAIL is JSON carrying the window,
    // `used_count`, `retry_after_seconds` and `retry_at` — `rpcError` below
    // forwards both untouched, so the app never has to show a bare code.
    const { data, error } = await asUser.rpc('customer_start_topup', {
      _amount_kobo: amount,
      _idem: idem,
    });
    if (error) rpcError(error);
    const topup = data as {
      intent_id: string;
      reference: string;
      amount_kobo: number;
      state: string;
      authorization_url: string | null;
      replayed?: boolean;
    };

    if (topup.state === 'settled') {
      return json({ configured: paystackConfigured(), kind: 'wallet_topup', topup });
    }

    const url = await checkoutUrlFor(sb, topup.intent_id, {
      email: caller.email,
      userId: caller.userId,
      callbackUrl,
      metadata: {
        kind: 'wallet_topup',
        user_id: caller.userId,
        intent_id: topup.intent_id,
      },
    });
    if (!url.configured) return json({ configured: false, kind: 'wallet_topup', topup });

    return json({
      configured: true,
      kind: 'wallet_topup',
      topup: { ...topup, state: 'redirect', authorization_url: url.authorization_url },
    });
  }),
);

/**
 * The one Paystack call, and the idempotency around it.
 *
 * If the intent already carries a url — a double-tapped Pay, a retry after a
 * dropped response — that url is returned and Paystack is not asked again.
 * Initialising twice against one reference is how a customer ends up looking at
 * two live checkout pages for one order.
 */
async function checkoutUrlFor(
  // deno-lint-ignore no-explicit-any
  sb: any,
  intentId: string,
  ctx: {
    email: string | null;
    userId: string;
    callbackUrl: string | undefined;
    metadata: Record<string, unknown>;
  },
): Promise<{ configured: boolean; authorization_url?: string }> {
  const { data: row } = await sb
    .from('payment_intents')
    .select('id, external_ref, amount_minor, status, purpose, hosted_checkout_url, raw_metadata')
    .eq('id', intentId)
    .maybeSingle();
  const intent = row as Intent | null;
  if (!intent)
    throw new HttpError(404, 'intent_not_found', 'The payment we just created has gone missing.');
  if (intent.hosted_checkout_url) {
    return { configured: true, authorization_url: intent.hosted_checkout_url };
  }
  if (!paystackConfigured()) return { configured: false };

  const channels = Array.isArray(intent.raw_metadata?.channels)
    ? (intent.raw_metadata!.channels as string[])
    : undefined;

  const init = await paystack<{
    authorization_url: string;
    access_code: string;
    reference: string;
  }>('/transaction/initialize', {
    method: 'POST',
    body: {
      email: await payableEmail(sb, ctx.email, ctx.userId),
      amount: intent.amount_minor,
      currency: 'NGN',
      reference: intent.external_ref,
      callback_url: ctx.callbackUrl,
      channels,
      metadata: { ...ctx.metadata, reference: intent.external_ref },
    },
  });
  if (!init.ok)
    throw new HttpError(
      502,
      'paystack_error',
      init.body.message || 'Paystack could not start the payment.',
      {
        paystack_status: init.status,
        reference: intent.external_ref,
        intent_id: intent.id,
      },
    );

  const { data: attached, error } = await sb.rpc('pay__attach_checkout_url', {
    _intent_id: intent.id,
    _url: init.body.data.authorization_url,
    _meta: { access_code: init.body.data.access_code, initialized_at: new Date().toISOString() },
  });
  if (error) {
    // The url exists at Paystack but we could not record it. Hand it to the
    // customer anyway — refusing would strand a payment that is already live —
    // and say so in the logs so the gap is visible.
    console.error('[payments-checkout] pay__attach_checkout_url failed:', error.message);
    return { configured: true, authorization_url: init.body.data.authorization_url };
  }
  return {
    configured: true,
    authorization_url:
      (attached as { authorization_url?: string } | null)?.authorization_url ??
      init.body.data.authorization_url,
  };
}

/**
 * Paystack requires an email and rejects ones it considers undeliverable. An
 * Errand customer signs in by PHONE, so most of them have no email at all and
 * the demo data uses a reserved domain. Same fallback as billing-checkout, for
 * the same reason.
 *
 * The domain is the admin setting `payments.fallback_email_domain`
 * (20260918000010, admin-control K7), not a literal: it was `errand.ng` written
 * here, a domain nobody has bought, and Paystack sends its receipts to it. The
 * setting's default is that same value, so nothing changes until an admin sets
 * a domain Errand owns. Empty (or not a domain) is honoured: a customer with no
 * email of their own gets a clear 503 naming the setting, never an address on a
 * domain the admin did not choose.
 */
const UNUSABLE_TLDS = ['test', 'example', 'invalid', 'localhost', 'local', 'demo', 'internal'];

function usableEmail(value: string | null): boolean {
  if (!value) return false;
  const at = value.lastIndexOf('@');
  if (at < 1 || at === value.length - 1) return false;
  const domain = value.slice(at + 1).toLowerCase();
  if (!domain.includes('.') || domain.endsWith('.')) return false;
  return !UNUSABLE_TLDS.includes(domain.slice(domain.lastIndexOf('.') + 1));
}

/**
 * `payments.fallback_email_domain`, read with the service role on every call
 * (no cache: an admin's change applies to the next payment). A bare domain
 * such as `example.com.ng`; anything else is treated as not set.
 */
// deno-lint-ignore no-explicit-any
async function fallbackEmailDomain(sb: any): Promise<string | null> {
  const { data, error } = await sb
    .from('admin_settings')
    .select('value')
    .eq('key', 'payments.fallback_email_domain')
    .maybeSingle();
  if (error)
    throw new HttpError(
      500,
      'settings_unavailable',
      'Could not read payments.fallback_email_domain to start the payment.',
    );
  const raw = typeof data?.value === 'string' ? data.value.trim().toLowerCase() : '';
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(raw) ? raw : null;
}

// deno-lint-ignore no-explicit-any
async function payableEmail(sb: any, email: string | null, userId: string): Promise<string> {
  if (usableEmail(email)) return email as string;
  const { data } = await sb.auth.admin.getUserById(userId);
  const fromAuth = data?.user?.email ?? null;
  if (usableEmail(fromAuth)) return fromAuth as string;
  const domain = await fallbackEmailDomain(sb);
  const synthetic = domain ? `customer-${userId.slice(0, 8)}@${domain}` : null;
  if (!synthetic || !usableEmail(synthetic))
    throw new HttpError(
      503,
      'fallback_email_domain_not_set',
      'Card and transfer payments need an email address, this account has none, and Errand has no usable fallback email domain set (payments.fallback_email_domain in admin settings). Pay from the wallet, or ask Errand to set the domain.',
      { setting: 'payments.fallback_email_domain' },
    );
  return synthetic;
}

/**
 * Only a same-origin return url, and only http(s). A customer who has just paid
 * must not be sent somewhere we do not control with their reference in the query
 * string — that is a working phishing page with a real payment behind it.
 */
function safeCallback(value: string | undefined, req: Request): string | undefined {
  if (!value) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
  const allowed = (Deno.env.get('PAYMENTS_CALLBACK_ORIGINS') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowed.length === 0) {
    // Nothing configured: trust the origin the browser called us from, which the
    // gateway sets, rather than whatever the body claims.
    const origin = req.headers.get('origin');
    return origin && value.startsWith(origin) ? value : undefined;
  }
  return allowed.some((o) => value.startsWith(o)) ? value : undefined;
}
