'use server';

/**
 * Paying Errand back. One RPC, and it is Emeka's: `runner_repay_debt` moves the
 * money, writes the debt-ledger row and audits itself. There is deliberately no
 * top-up-and-repay path — funding a wallet is the existing Paystack flow, and a
 * repayment is always wallet → debt afterwards. Inventing a second money path
 * for the convenience of one drawer is how a ledger stops reconciling.
 */
import { z } from 'zod';
import { runnerAction, unwrap } from '@/lib/actions';

const repaySchema = z.object({
  amount_kobo: z.number().int().positive('Enter how much you want to pay back.'),
});

export const repayDebt = runnerAction(
  'debt.repay',
  async (sb, input: z.infer<typeof repaySchema>) =>
    unwrap(await sb.rpc('runner_repay_debt', { _amount_kobo: input.amount_kobo })),
  {
    schema: repaySchema,
    revalidate: ['/debt', '/wallet', '/'],
    // A rider at the debt ceiling is blocked from going online, not from
    // clearing what they owe — refusing the one action that unblocks them
    // would be the wrong trade.
    allowSuspended: true,
  },
);
