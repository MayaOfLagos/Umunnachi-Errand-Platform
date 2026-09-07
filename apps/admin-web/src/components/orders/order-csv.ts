import type { CsvColumn } from '@/lib/csv';
import type { OrderRow } from './types';

/**
 * The export an ops lead actually reconciles against: naira rather than kobo, names rather
 * than ids, and the issue flag so a spreadsheet can be filtered the same way the page is.
 */
export const ORDER_CSV_COLUMNS: readonly CsvColumn<OrderRow>[] = [
  { key: 'ref', header: 'Ref' },
  { key: 'placed_at', header: 'Placed at' },
  { key: 'status', header: 'Status' },
  { key: 'type', header: 'Type' },
  { key: 'customer_name', header: 'Customer' },
  { key: 'customer_phone', header: 'Customer phone' },
  { key: 'vendor_name', header: 'Vendor' },
  { key: 'runner_name', header: 'Runner' },
  { key: 'village_name', header: 'Village' },
  { key: 'subtotal_kobo', header: 'Subtotal (NGN)', value: (r) => (r.subtotal_kobo ?? 0) / 100 },
  {
    key: 'delivery_fee_kobo',
    header: 'Delivery fee (NGN)',
    value: (r) => (r.delivery_fee_kobo ?? 0) / 100,
  },
  {
    key: 'service_fee_kobo',
    header: 'Service fee (NGN)',
    value: (r) => (r.service_fee_kobo ?? 0) / 100,
  },
  { key: 'tip_kobo', header: 'Tip (NGN)', value: (r) => (r.tip_kobo ?? 0) / 100 },
  { key: 'total_kobo', header: 'Total (NGN)', value: (r) => (r.total_kobo ?? 0) / 100 },
  { key: 'refunded_kobo', header: 'Refunded (NGN)', value: (r) => (r.refunded_kobo ?? 0) / 100 },
  { key: 'paid_with', header: 'Paid with' },
  { key: 'payment_status', header: 'Payment status' },
  { key: 'delivered_at', header: 'Delivered at' },
  { key: 'cancelled_at', header: 'Cancelled at' },
  { key: 'cancel_reason', header: 'Cancel reason' },
  { key: 'issue', header: 'Issue' },
];
