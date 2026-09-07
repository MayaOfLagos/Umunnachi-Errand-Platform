/**
 * Paystack — the only place the admin talks to the payment provider.
 *
 * Server only. `PAYSTACK_SECRET_KEY` is read from `process.env` at call time and never
 * logged, returned, or written anywhere. When it is absent every function returns
 * `{ configured: false }` and the caller must leave the row in a truthful state — a payout
 * stays `processing` with `failure_reason = 'provider not configured'`. There is no
 * "simulate success" path: an operator reading /payouts has to be able to trust that a row
 * marked paid was actually paid.
 *
 *   const result = await initiateTransfer({ ... });
 *   if (!result.configured) { ...record 'provider not configured'... }
 *   else if (!result.ok)     { ...record result.error... }
 *   else                     { ...record result.data.reference... }
 */
import 'server-only';

const API_BASE = 'https://api.paystack.co';
const TIMEOUT_MS = 15_000;

export type ProviderResult<T> =
  /** `PAYSTACK_SECRET_KEY` is not set — the feature degrades, it does not fail or fake. */
  | { configured: false }
  | { configured: true; ok: true; data: T }
  | { configured: true; ok: false; error: string };

export interface TransferResult {
  /** Paystack's transfer reference — stored as `payouts.external_ref`. */
  reference: string;
  /** `pending` | `otp` | `success` | `failed` | `reversed` as Paystack reports it. */
  status: string;
  transferCode: string | null;
}

export interface RefundResult {
  reference: string;
  status: string;
  amountKobo: number | null;
}

export interface InitiateTransferInput {
  /** Integer kobo, as stored. */
  amountKobo: number;
  /** Our own idempotent reference — the payout id. */
  reference: string;
  /** Shown on the payee's statement. */
  reason: string;
  /** Not masked: this is the only place the real account number is allowed to travel. */
  accountNumber: string;
  accountName: string;
  /** Paystack bank code. We store a bank *name*, so it is resolved first. */
  bankName: string;
  currency?: string;
}

export interface RefundTransactionInput {
  /** The provider's transaction reference — `payment_intents.external_ref`. */
  transactionRef: string;
  amountKobo: number;
  reason?: string;
}

/**
 * Whether the provider is usable at all. Cheap enough to call from a page so the
 * "Paystack is not configured" banner can render without attempting a request.
 */
export function isPaystackConfigured(): boolean {
  return secretKey() !== null;
}

/**
 * Send money to a payee. Paystack requires a *transfer recipient* before a transfer, so this
 * resolves the bank code, creates (or reuses) the recipient, then transfers — one call from
 * the caller's point of view.
 */
export async function initiateTransfer(
  input: InitiateTransferInput,
): Promise<ProviderResult<TransferResult>> {
  const key = secretKey();
  if (!key) return { configured: false };

  const bank = await resolveBankCode(key, input.bankName, input.currency ?? 'NGN');
  if (!bank.ok) return { configured: true, ok: false, error: bank.error };

  const recipient = await request<{ recipient_code?: string }>(key, '/transferrecipient', {
    method: 'POST',
    body: {
      type: 'nuban',
      name: input.accountName,
      account_number: input.accountNumber,
      bank_code: bank.code,
      currency: input.currency ?? 'NGN',
    },
  });
  if (!recipient.ok) return { configured: true, ok: false, error: recipient.error };

  const recipientCode = recipient.data.recipient_code;
  if (!recipientCode) {
    return { configured: true, ok: false, error: 'Paystack did not return a transfer recipient.' };
  }

  const transfer = await request<{ reference?: string; status?: string; transfer_code?: string }>(
    key,
    '/transfer',
    {
      method: 'POST',
      body: {
        source: 'balance',
        amount: input.amountKobo,
        recipient: recipientCode,
        reason: input.reason,
        reference: input.reference,
        currency: input.currency ?? 'NGN',
      },
    },
  );
  if (!transfer.ok) return { configured: true, ok: false, error: transfer.error };

  return {
    configured: true,
    ok: true,
    data: {
      reference: transfer.data.reference ?? input.reference,
      status: transfer.data.status ?? 'pending',
      transferCode: transfer.data.transfer_code ?? null,
    },
  };
}

/** Read a transfer back from Paystack — used to confirm a payout that was left `processing`. */
export async function fetchTransfer(reference: string): Promise<ProviderResult<TransferResult>> {
  const key = secretKey();
  if (!key) return { configured: false };

  const result = await request<{ reference?: string; status?: string; transfer_code?: string }>(
    key,
    `/transfer/verify/${encodeURIComponent(reference)}`,
    { method: 'GET' },
  );
  if (!result.ok) return { configured: true, ok: false, error: result.error };

  return {
    configured: true,
    ok: true,
    data: {
      reference: result.data.reference ?? reference,
      status: result.data.status ?? 'unknown',
      transferCode: result.data.transfer_code ?? null,
    },
  };
}

/**
 * Refund a card charge at the provider. The admin's own /refunds page credits the customer's
 * wallet instead (that is what `admin_issue_refund` does); this exists for the card-refund
 * path that `cancel-order` will use.
 */
export async function refundTransaction(
  input: RefundTransactionInput,
): Promise<ProviderResult<RefundResult>> {
  const key = secretKey();
  if (!key) return { configured: false };

  const result = await request<{
    transaction?: { reference?: string };
    status?: string;
    amount?: number;
  }>(key, '/refund', {
    method: 'POST',
    body: {
      transaction: input.transactionRef,
      amount: input.amountKobo,
      merchant_note: input.reason,
    },
  });
  if (!result.ok) return { configured: true, ok: false, error: result.error };

  return {
    configured: true,
    ok: true,
    data: {
      reference: result.data.transaction?.reference ?? input.transactionRef,
      status: result.data.status ?? 'pending',
      amountKobo: typeof result.data.amount === 'number' ? result.data.amount : null,
    },
  };
}

// ---------------------------------------------------------------------------
// Internals — nothing below returns or logs the key.
// ---------------------------------------------------------------------------

function secretKey(): string | null {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  return key ? key : null;
}

type Attempt<T> = { ok: true; data: T } | { ok: false; error: string };

async function request<T>(
  key: string,
  path: string,
  init: { method: 'GET' | 'POST'; body?: unknown },
): Promise<Attempt<T>> {
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });

    const payload = (await response.json().catch(() => null)) as {
      status?: boolean;
      message?: string;
      data?: T;
    } | null;

    if (!response.ok || payload?.status === false) {
      return {
        ok: false,
        error: payload?.message?.trim() || `Paystack returned HTTP ${response.status}.`,
      };
    }
    if (!payload || payload.data === undefined) {
      return { ok: false, error: 'Paystack returned an unexpected response.' };
    }
    return { ok: true, data: payload.data };
  } catch (e) {
    // Message only — never the request, which carries the account number.
    if (e instanceof Error && e.name === 'TimeoutError') {
      return { ok: false, error: 'Paystack did not respond in time. Check the transfer manually.' };
    }
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't reach Paystack." };
  }
}

/**
 * Paystack's bank list, cached per currency.
 *
 * Without this, approving a batch of payouts refetches the whole list once per payout — the
 * list is hundreds of entries and changes about as often as Nigerian banks are founded.
 */
const bankListCache = new Map<
  string,
  { fetchedAt: number; banks: Array<{ name?: string; code?: string }> }
>();
const BANK_CACHE_TTL_MS = 10 * 60 * 1000;

async function bankList(
  key: string,
  currency: string,
): Promise<Attempt<Array<{ name?: string; code?: string }>>> {
  const cached = bankListCache.get(currency);
  if (cached && Date.now() - cached.fetchedAt < BANK_CACHE_TTL_MS) {
    return { ok: true, data: cached.banks };
  }
  const result = await request<Array<{ name?: string; code?: string }>>(
    key,
    `/bank?currency=${encodeURIComponent(currency)}`,
    { method: 'GET' },
  );
  if (result.ok) bankListCache.set(currency, { fetchedAt: Date.now(), banks: result.data });
  return result;
}

/** We store bank names; Paystack transfers need its own bank code. */
async function resolveBankCode(
  key: string,
  bankName: string,
  currency: string,
): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const banks = await bankList(key, currency);
  if (!banks.ok) return { ok: false, error: banks.error };

  const wanted = normaliseBank(bankName);
  const match =
    banks.data.find((b) => normaliseBank(b.name ?? '') === wanted) ??
    banks.data.find((b) => normaliseBank(b.name ?? '').startsWith(wanted));

  if (!match?.code) {
    return {
      ok: false,
      error: `Paystack does not recognise the bank "${bankName}". Fix the payee's bank details and try again.`,
    };
  }
  return { ok: true, code: match.code };
}

function normaliseBank(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(bank|plc|limited|ltd|nigeria)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}
