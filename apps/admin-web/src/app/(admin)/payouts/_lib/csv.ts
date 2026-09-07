import type { CsvColumn } from '@/lib/csv';
import type { PayoutRow } from './constants';

/**
 * Kobo → naira, and the destination account stays masked: an export lands in inboxes and
 * shared drives, and a full account number has no business travelling there.
 */
export const PAYOUT_CSV_COLUMNS: readonly CsvColumn<PayoutRow>[] = [
  { key: 'user_name', header: 'Payee' },
  { key: 'user_phone', header: 'Phone' },
  { key: 'kind', header: 'Payee type' },
  { key: 'amount_kobo', header: 'Amount (₦)', value: (r) => (r.amount_kobo ?? 0) / 100 },
  { key: 'currency', header: 'Currency' },
  { key: 'status', header: 'Status' },
  { key: 'destination_bank', header: 'Bank' },
  { key: 'destination_account_name', header: 'Account name' },
  { key: 'destination_account_masked', header: 'Account (masked)' },
  { key: 'external_ref', header: 'Provider reference' },
  { key: 'failure_reason', header: 'Failure reason' },
  { key: 'period_start', header: 'Period start' },
  { key: 'period_end', header: 'Period end' },
  { key: 'requested_at', header: 'Requested' },
  { key: 'processed_at', header: 'Processed' },
  { key: 'paid_at', header: 'Paid' },
  { key: 'id', header: 'Payout ID' },
];
