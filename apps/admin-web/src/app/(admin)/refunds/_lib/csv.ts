import type { CsvColumn } from '@/lib/csv';
import type { RefundRow } from './queries';

export const REFUND_CSV_COLUMNS: readonly CsvColumn<RefundRow>[] = [
  { key: 'created_at', header: 'When' },
  { key: 'order_ref', header: 'Order' },
  { key: 'user_name', header: 'Customer' },
  { key: 'user_phone', header: 'Phone' },
  { key: 'amount_kobo', header: 'Refund (₦)', value: (r) => (r.amount_kobo ?? 0) / 100 },
  {
    key: 'order_total_kobo',
    header: 'Order total (₦)',
    value: (r) => (r.order_total_kobo ?? 0) / 100,
  },
  { key: 'status', header: 'Status' },
  { key: 'reason', header: 'Reason' },
  { key: 'issued_by_name', header: 'Issued by', value: (r) => r.issued_by_name ?? 'System' },
  { key: 'intent_provider', header: 'Original provider' },
  { key: 'intent_external_ref', header: 'Original payment reference' },
  { key: 'id', header: 'Transaction ID' },
];
