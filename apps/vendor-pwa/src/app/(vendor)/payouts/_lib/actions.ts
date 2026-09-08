'use server';

/**
 * Payouts actions — bank accounts and payout requests. `bank-resolve` (Paystack)
 * is the only way to add or verify a bank account: it upserts `vendor_bank_accounts`
 * and audits itself (`bank_account.verified`), so `resolveBankAccount` just forwards
 * to it through the user's JWT (see 08-FINDINGS, Obi 03:55/03:20). Everything else is
 * a `vendor_*` RPC, which also audits itself. No secret ever touches this file.
 */
import { z } from 'zod';
import { unwrap, vendorAction } from '@/lib/actions';
import { EdgeFunctionError, invokeEdgeFunction } from '@/lib/edge';
import { humanize } from '@/lib/status';
import type { BankOption } from '@/lib/providers/paystack';

/**
 * `EdgeFunctionError.message` is a generic "Edge function X failed with 422: <code>."
 * — losing detail like Paystack's own rejection reason (`bank-resolve`'s
 * `resolve_failed` carries it in `message`). Prefer the parsed body's `message`, then
 * humanise the `error` code, before falling back to the generic wrapper text.
 */
function edgeErrorMessage(e: EdgeFunctionError): string {
  const body = e.body as { error?: string; message?: string } | null | undefined;
  if (body?.message && typeof body.message === 'string') return body.message;
  if (body?.error && typeof body.error === 'string') return `${humanize(body.error)}.`;
  return e.message;
}

export interface BankListResult {
  configured: boolean;
  banks: BankOption[];
}

/** GET bank-resolve — the bank list, or the truthful not-configured state. */
export const getBankList = vendorAction(
  'payouts.bank_list',
  async (): Promise<BankListResult> => {
    try {
      return await invokeEdgeFunction<BankListResult>('bank-resolve', undefined, { method: 'GET' });
    } catch (e) {
      if (e instanceof EdgeFunctionError) throw new Error(edgeErrorMessage(e));
      throw e;
    }
  },
  { feature: 'payouts' },
);

const resolveSchema = z.object({
  bank_code: z.string().trim().min(1, 'Pick a bank.'),
  account_number: z
    .string()
    .trim()
    .regex(/^\d{10}$/, 'Nigerian account numbers are 10 digits.'),
  make_default: z.boolean().optional(),
});

export interface ResolveBankAccountResult {
  configured: boolean;
  id?: string;
  bank_code?: string;
  bank_name?: string | null;
  account_last4?: string;
  account_name?: string;
  verified?: boolean;
  is_default?: boolean;
}

/** POST bank-resolve — verifies the account with Paystack AND saves it. One step. */
export const resolveBankAccount = vendorAction(
  'payouts.bank_resolve',
  async (_sb, input: z.infer<typeof resolveSchema>) => {
    try {
      return await invokeEdgeFunction<ResolveBankAccountResult>('bank-resolve', input);
    } catch (e) {
      if (e instanceof EdgeFunctionError) throw new Error(edgeErrorMessage(e));
      throw e;
    }
  },
  { schema: resolveSchema, feature: 'payouts', revalidate: ['/payouts', '/wallet'] },
);

const idSchema = z.object({ id: z.string().uuid() });

export const setDefaultBankAccount = vendorAction(
  'payouts.set_default_bank',
  async (sb, input: z.infer<typeof idSchema>) =>
    unwrap(await sb.rpc('vendor_set_default_bank_account', { _id: input.id })),
  { schema: idSchema, feature: 'payouts', revalidate: ['/payouts'] },
);

export const removeBankAccount = vendorAction(
  'payouts.remove_bank',
  async (sb, input: z.infer<typeof idSchema>) => {
    await unwrap(await sb.rpc('vendor_remove_bank_account', { _id: input.id }));
  },
  { schema: idSchema, feature: 'payouts', revalidate: ['/payouts'] },
);

const requestPayoutSchema = z.object({
  amount_kobo: z.number().int().positive('Enter an amount.'),
  bank_account_id: z.string().uuid('Pick a bank account.'),
});

export const requestPayout = vendorAction(
  'payouts.request',
  async (sb, input: z.infer<typeof requestPayoutSchema>) =>
    unwrap(
      await sb.rpc('vendor_request_payout', {
        _amount_kobo: input.amount_kobo,
        _bank_account_id: input.bank_account_id,
      }),
    ),
  { schema: requestPayoutSchema, feature: 'payouts', revalidate: ['/payouts', '/wallet'] },
);

const cancelPayoutSchema = z.object({ id: z.string().uuid() });

export const cancelPayout = vendorAction(
  'payouts.cancel',
  async (sb, input: z.infer<typeof cancelPayoutSchema>) =>
    unwrap(await sb.rpc('vendor_cancel_payout', { _id: input.id })),
  { schema: cancelPayoutSchema, feature: 'payouts', revalidate: ['/payouts', '/wallet'] },
);
