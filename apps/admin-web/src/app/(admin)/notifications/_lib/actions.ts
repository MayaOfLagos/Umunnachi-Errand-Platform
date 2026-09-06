'use server';

import { z } from 'zod';
import { adminAction, unwrap } from '@/lib/actions';
import type { NotificationRow } from './queries';

const resendSchema = z.object({ id: z.string().uuid() });

/**
 * `admin_resend_notification` inserts a fresh `notification_log` row copying the original's
 * channel/template/destination, `status = 'pending'`. Actual delivery happens once the
 * `send-notification` Edge Function ships — the new row stays `pending` until then, which
 * the UI states plainly rather than implying the message went out.
 */
export const resendNotification = adminAction(
  'notification.resend',
  async (sb, input: z.infer<typeof resendSchema>) =>
    unwrap(await sb.rpc('admin_resend_notification', { _id: input.id })) as NotificationRow,
  { schema: resendSchema, revalidate: () => ['/notifications'] },
);
