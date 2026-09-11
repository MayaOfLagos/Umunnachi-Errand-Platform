'use server';

/**
 * Payouts actions — bank accounts and payout requests. `bank-resolve`
 * (Paystack) is the only way to add or verify a bank account: it upserts
 * `runner_bank_accounts` and calls `runner_verify_bank_account` itself (which
 * audits `bank_account.verified`), so `resolveBankAccount` just forwards to it
 * through the rider's own JWT — same pattern as
 * `apps/vendor-pwa/src/app/(vendor)/payouts/_lib/actions.ts`, which solved this
 * first. Everything else is a `runner_*` RPC, which also audits itself. No
 * secret ever touches this file.
 */
import { z } from 'zod';
import { runnerAction, unwrap } from '@/lib/actions';
import { EdgeFunctionError, invokeEdgeFunction } from '@/lib/edge';
import { moneyRpc } from '@/lib/money-rpc';
import { humanize } from '@/lib/format';
import type { BankOption } from '@/lib/providers/paystack';

/**
 * `EdgeFunctionError.message` is a generic "Edge function X failed with 422: <code>."
 * — losing detail like Paystack's own rejection reason (`bank-resolve`'s
 * `resolve_failed` carries it in `message`). Prefer the parsed body's
 * `message`, then humanise the `error` code, before falling back to the
 * generic wrapper text.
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
export const getBankList = runnerAction('payouts.bank_list', async (): Promise<BankListResult> => {
  try {
    return await invokeEdgeFunction<BankListResult>('bank-resolve', undefined, { method: 'GET' });
  } catch (e) {
    if (e instanceof EdgeFunctionError) throw new Error(edgeErrorMessage(e));
    throw e;
  }
});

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
  subject?: 'runner';
  id?: string;
  bank_code?: string;
  bank_name?: string | null;
  account_last4?: string;
  account_name?: string;
  verified?: boolean;
  is_default?: boolean;
}

/** POST bank-resolve — verifies the account with Paystack AND saves it. One step. */
export const resolveBankAccount = runnerAction(
  'payouts.bank_resolve',
  async (_sb, input: z.infer<typeof resolveSchema>) => {
    try {
      return await invokeEdgeFunction<ResolveBankAccountResult>('bank-resolve', {
        ...input,
        subject: 'runner',
      });
    } catch (e) {
      if (e instanceof EdgeFunctionError) throw new Error(edgeErrorMessage(e));
      throw e;
    }
  },
  { schema: resolveSchema, revalidate: ['/payouts', '/wallet'] },
);

const idSchema = z.object({ id: z.string().uuid() });

export const setDefaultBankAccount = runnerAction(
  'payouts.set_default_bank',
  async (sb, input: z.infer<typeof idSchema>) =>
    unwrap(await sb.rpc('runner_set_default_bank_account', { _id: input.id })),
  { schema: idSchema, revalidate: ['/payouts'] },
);

export const removeBankAccount = runnerAction(
  'payouts.remove_bank',
  async (sb, input: z.infer<typeof idSchema>) => {
    await unwrap(await sb.rpc('runner_remove_bank_account', { _id: input.id }));
  },
  { schema: idSchema, revalidate: ['/payouts'] },
);

const requestPayoutSchema = z.object({
  amount_kobo: z.number().int().positive('Enter an amount.'),
  bank_account_id: z.string().uuid('Pick a bank account.'),
  speed: z.enum(['standard', 'instant']).default('standard'),
});

/**
 * The speed is named, the fee is not. `runner_request_payout` resolves the fee
 * from the rider's plan inside the function and ignores anything a client might
 * send — a rider who was shown ₦0 and charged ₦50 is exactly the failure this
 * slice exists to prevent, and the only way to be sure of that is for the
 * client never to be part of the arithmetic.
 */
export const requestPayout = runnerAction(
  'payouts.request',
  async (sb, input: z.infer<typeof requestPayoutSchema>) =>
    unwrap(
      await moneyRpc(sb, 'runner_request_payout', {
        _amount_kobo: input.amount_kobo,
        _bank_account_id: input.bank_account_id,
        _speed: input.speed,
      }),
    ),
  { schema: requestPayoutSchema, revalidate: ['/payouts', '/wallet'] },
);

const cancelPayoutSchema = z.object({ payout_id: z.string().uuid() });

export const cancelPayout = runnerAction(
  'payouts.cancel',
  async (sb, input: z.infer<typeof cancelPayoutSchema>) =>
    unwrap(await sb.rpc('runner_cancel_payout', { _payout_id: input.payout_id })),
  { schema: cancelPayoutSchema, revalidate: ['/payouts', '/wallet'] },
);
