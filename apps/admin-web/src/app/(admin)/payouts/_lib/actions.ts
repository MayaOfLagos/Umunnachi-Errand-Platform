'use server';

import { z } from 'zod';
import { ActionError, adminAction, unwrap, type AdminClient } from '@/lib/actions';
import { initiateTransfer } from '@/lib/providers/paystack';
import type { TableSearchParams } from '@/lib/table-search-params';
import { NOT_CONFIGURED_REASON, type PayoutRow, type PayoutStatus } from './constants';
import { loadPayoutsForExport } from './queries';

export interface PayoutOutcome {
  payoutId: string;
  /** Where the payout actually ended up after the provider step. */
  status: 'processing' | 'paid' | 'failed';
  /** False when `PAYSTACK_SECRET_KEY` is absent — no transfer was attempted. */
  providerConfigured: boolean;
  /** Plain-English sentence for the toast. */
  message: string;
}

export interface BulkPayoutOutcome {
  approved: number;
  skipped: number;
  providerConfigured: boolean;
  paid: number;
  processing: number;
  failed: number;
  /** Approved, but the provider step itself broke. These need a human to look at them. */
  errored: number;
}

const idSchema = z.object({ id: z.string().uuid() });

/**
 * Approve (or retry) one payout: the RPC moves it to Processing and reserves nothing new,
 * then we try the provider and record whatever actually happened.
 *
 * Retrying a *failed* payout does not reserve funds a second time — the original debit was
 * released by a compensating credit when it failed (the ledger is append-only). The confirm
 * dialog says so before the operator commits.
 */
export const approvePayout = adminAction(
  'payout.approve',
  async (sb, input: z.infer<typeof idSchema>): Promise<PayoutOutcome> => {
    unwrap(await sb.rpc('admin_approve_payout', { _payout_id: input.id }));
    return sendViaProvider(sb, input.id);
  },
  { schema: idSchema, revalidate: ['/payouts', '/wallet-recon'] },
);

const bulkSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(100) });

/**
 * Bulk approve from the Pending tab. One audit row per payout, written by the RPC.
 *
 * The RPC approves every payout in one transaction, so by the time the provider step starts
 * they are all already `processing`. If one provider attempt then throws, the rest must still
 * be attempted: abandoning the loop would leave those payouts sitting in `processing` with no
 * reason recorded, which reads exactly like a transfer the provider accepted. So each payout
 * is attempted independently, a broken one is marked failed (which also releases its reserved
 * money), and the count comes back so the operator knows to look.
 */
export const approvePayouts = adminAction(
  'payout.approve_bulk',
  async (sb, input: z.infer<typeof bulkSchema>): Promise<BulkPayoutOutcome> => {
    const result = unwrap(await sb.rpc('admin_approve_payouts', { _payout_ids: input.ids })) as {
      approved?: number;
      skipped?: number;
      ids?: string[];
    } | null;

    const approvedIds = result?.ids ?? [];
    const outcomes: PayoutOutcome[] = [];
    let errored = 0;

    for (const id of approvedIds) {
      try {
        outcomes.push(await sendViaProvider(sb, id));
      } catch {
        errored += 1;
        try {
          await mark(sb, id, 'failed', null, 'The approval could not be completed. Try again.');
        } catch {
          // Even marking it failed did not work. The row stays in `processing`; the
          // `errored` count is what tells the operator to go and look at it.
        }
      }
    }

    return {
      approved: result?.approved ?? approvedIds.length,
      skipped: result?.skipped ?? 0,
      providerConfigured: outcomes.every((o) => o.providerConfigured) && outcomes.length > 0,
      paid: outcomes.filter((o) => o.status === 'paid').length,
      processing: outcomes.filter((o) => o.status === 'processing').length,
      failed: outcomes.filter((o) => o.status === 'failed').length,
      errored,
    };
  },
  { schema: bulkSchema, revalidate: ['/payouts', '/wallet-recon'] },
);

const markSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['paid', 'failed', 'cancelled']),
  external_ref: z.string().trim().max(120).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
});

/**
 * Record an outcome the platform did not produce — a bank-portal transfer, a payout the bank
 * bounced. `failed` and `cancelled` release the reserved funds with a compensating credit
 * (the RPC does this); `paid` is terminal.
 */
export const markPayout = adminAction(
  'payout.mark',
  async (sb, input: z.infer<typeof markSchema>): Promise<PayoutStatus> => {
    if (input.status !== 'paid' && !input.note?.trim()) {
      throw new ActionError(
        'Say why this payout is being marked — the reason is stored on the row.',
      );
    }
    unwrap(
      await sb.rpc('admin_mark_payout', {
        _payout_id: input.id,
        _status: input.status,
        _external_ref: input.external_ref?.trim() || undefined,
        _note: input.note?.trim() || undefined,
      }),
    );
    return input.status;
  },
  { schema: markSchema, revalidate: ['/payouts', '/wallet-recon'] },
);

export interface PayoutLedgerEntry {
  id: string;
  type: string | null;
  direction: string | null;
  signed_kobo: number | null;
  status: string | null;
  note: string | null;
  created_at: string | null;
  actor_name: string | null;
}

/**
 * The ledger rows tied to one payout: the reservation debit taken when it was requested, and
 * the compensating credit if it later failed. Two rows, not an edit — that is what
 * "append-only" looks like on screen.
 */
export const loadPayoutLedger = adminAction(
  'payout.ledger',
  async (sb, input: z.infer<typeof idSchema>): Promise<PayoutLedgerEntry[]> => {
    const { data, error } = await sb
      .from('admin_wallet_ledger')
      .select('id, type, direction, signed_kobo, status, note, created_at, actor_name')
      .eq('related_payout_id', input.id)
      .order('created_at', { ascending: true })
      .limit(20);
    if (error) throw error;
    return (data ?? []).map((r) => ({ ...r, id: r.id ?? '' }));
  },
  { schema: idSchema },
);

const exportSchema = z.object({
  q: z.string().default(''),
  facets: z.record(z.string(), z.array(z.string())).default({}),
});

export const exportPayouts = adminAction(
  'payout.export',
  async (_sb, input: z.infer<typeof exportSchema>): Promise<PayoutRow[]> =>
    loadPayoutsForExport({
      page: 1,
      size: 20,
      sort: null,
      dir: 'desc',
      q: input.q,
      facets: input.facets,
    } satisfies TableSearchParams),
  { schema: exportSchema },
);

// ---------------------------------------------------------------------------

/**
 * Attempt the transfer and write back the truth.
 *
 * - No key      → the payout stays `processing` with `failure_reason = 'provider not configured'`.
 * - Provider no → `failed`, with the provider's own message as the reason (funds released).
 * - Provider ok → `paid` when the transfer already succeeded, otherwise `processing` with the
 *                 provider's reference stored so it can be verified later.
 *
 * There is deliberately no branch that marks a payout paid without the provider saying so.
 */
async function sendViaProvider(sb: AdminClient, payoutId: string): Promise<PayoutOutcome> {
  const { data: payout, error } = await sb
    .from('payouts')
    .select(
      'id, amount_kobo, currency, destination_account_number, destination_account_name, destination_bank',
    )
    .eq('id', payoutId)
    .single();
  if (error) throw error;
  if (!payout) throw new ActionError('That payout no longer exists.', 'not_found');

  const transfer = await initiateTransfer({
    amountKobo: payout.amount_kobo,
    reference: payout.id,
    reason: 'Errand payout',
    accountNumber: payout.destination_account_number,
    accountName: payout.destination_account_name,
    bankName: payout.destination_bank,
    currency: payout.currency,
  });

  if (!transfer.configured) {
    await mark(sb, payoutId, 'processing', null, NOT_CONFIGURED_REASON);
    return {
      payoutId,
      status: 'processing',
      providerConfigured: false,
      message: `No transfer was sent: ${NOT_CONFIGURED_REASON}. The payout is waiting in Processing — pay it from the bank portal, then mark it paid with the bank's reference.`,
    };
  }

  if (!transfer.ok) {
    await mark(sb, payoutId, 'failed', null, transfer.error);
    return {
      payoutId,
      status: 'failed',
      providerConfigured: true,
      message: `${transfer.error} The reserved money has been released back to the payee's wallet.`,
    };
  }

  const succeeded = transfer.data.status === 'success';
  const status: 'paid' | 'processing' = succeeded ? 'paid' : 'processing';
  await mark(
    sb,
    payoutId,
    status,
    transfer.data.reference,
    succeeded ? null : `Paystack reports the transfer as ${transfer.data.status}.`,
  );
  return {
    payoutId,
    status,
    providerConfigured: true,
    message: succeeded
      ? `Paystack confirmed the transfer (${transfer.data.reference}).`
      : `Paystack accepted the transfer and reports it as ${transfer.data.status}. It stays in Processing until confirmed.`,
  };
}

async function mark(
  sb: AdminClient,
  payoutId: string,
  status: PayoutStatus,
  externalRef: string | null,
  note: string | null,
): Promise<void> {
  unwrap(
    await sb.rpc('admin_mark_payout', {
      _payout_id: payoutId,
      _status: status,
      _external_ref: externalRef ?? undefined,
      _note: note ?? undefined,
    }),
  );
}
