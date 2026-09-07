import type { CsvColumn } from '@/lib/csv';
import type { PaymentRow } from './queries';

/**
 * Kobo becomes naira in the export: a spreadsheet column headed "Amount (₦)" that actually
 * held kobo is how a reconciliation goes wrong by a factor of 100. Values are plain numbers
 * so Excel sums them; `lib/csv` adds the BOM that makes ₦ render.
 */
export const PAYMENT_CSV_COLUMNS: readonly CsvColumn<PaymentRow>[] = [
  { key: 'external_ref', header: 'Reference' },
  { key: 'provider', header: 'Provider' },
  { key: 'status', header: 'Status' },
  { key: 'purpose', header: 'Purpose' },
  { key: 'currency', header: 'Currency' },
  { key: 'amount_minor', header: 'Amount (₦)', value: (r) => (r.amount_minor ?? 0) / 100 },
  { key: 'refunded_kobo', header: 'Refunded (₦)', value: (r) => (r.refunded_kobo ?? 0) / 100 },
  { key: 'user_name', header: 'Customer' },
  { key: 'user_phone', header: 'Phone' },
  { key: 'order_ref', header: 'Order' },
  { key: 'order_status', header: 'Order status' },
  { key: 'failure_reason', header: 'Failure reason' },
  { key: 'created_at', header: 'Created' },
  { key: 'settled_at', header: 'Settled' },
  { key: 'id', header: 'Intent ID' },
];
