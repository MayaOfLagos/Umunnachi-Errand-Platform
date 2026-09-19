/**
 * Input schemas for the order actions. Kept next to the actions so the dialogs and the
 * server validate the same thing; every message is written for an operator to read.
 */
import { z } from 'zod';

const orderId = z.string().uuid('Pick an order first.');

/** Just an order id — used by the reads the Sheet and the dialogs make. */
export const orderIdSchema = z.object({ id: orderId });

export const cancelOrderSchema = z.object({
  order_id: orderId,
  reason: z.string().trim().min(3, 'Say why in a few words — it goes in the audit log.').max(500),
  /** Overrides the policy percentage for this cancellation only. */
  refund_pct: z.number().int().min(0).max(100).nullable().optional(),
});
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;

/** What the cancel dialog asks `admin_cancel_preview` before the operator confirms. */
export const cancelPreviewSchema = z.object({
  order_id: orderId,
  refund_pct: z.number().int().min(0).max(100).nullable().optional(),
});
export type CancelPreviewInput = z.infer<typeof cancelPreviewSchema>;

/** What the dispute dialog asks `admin_dispute_preview` before the operator confirms. */
export const disputePreviewSchema = z.object({
  order_id: orderId,
  /** The admin's own refund figure; the split's wins when it is larger. */
  refund_kobo: z.number().int().min(0).max(100_000_000).default(0),
});
export type DisputePreviewInput = z.infer<typeof disputePreviewSchema>;

export const markDisputedSchema = z.object({
  order_id: orderId,
  reason: z.string().trim().min(3, 'Describe the dispute in a few words.').max(500),
});
export type MarkDisputedInput = z.infer<typeof markDisputedSchema>;

export const resolveDisputeSchema = z.object({
  order_id: orderId,
  outcome: z.enum(['delivered', 'cancelled']),
  resolution: z.string().trim().min(3, 'Write what you decided and why.').max(1000),
  /** Capped server-side at total − already refunded. */
  refund_kobo: z.number().int().min(0).max(100_000_000).default(0),
});
export type ResolveDisputeInput = z.infer<typeof resolveDisputeSchema>;

export const addOrderNoteSchema = z.object({
  order_id: orderId,
  note: z.string().trim().min(1, 'The note is empty.').max(1000),
});
export type AddOrderNoteInput = z.infer<typeof addOrderNoteSchema>;

export const redispatchOrderSchema = z.object({ order_id: orderId });
export type RedispatchOrderInput = z.infer<typeof redispatchOrderSchema>;

/** Hard ceiling on a CSV export; past this the operator should narrow the date range. */
export const EXPORT_ROW_CAP = 5000;

export const exportAllOrdersSchema = z.object({
  /** The list's own query string, so the export is exactly what is on screen. */
  query: z.string().max(2000),
  activeOnly: z.boolean().default(false),
});
export type ExportAllOrdersInput = z.infer<typeof exportAllOrdersSchema>;

export const reassignRunnerSchema = z.object({
  order_id: orderId,
  runner_id: z.string().uuid('Pick a runner.'),
});
export type ReassignRunnerInput = z.infer<typeof reassignRunnerSchema>;
