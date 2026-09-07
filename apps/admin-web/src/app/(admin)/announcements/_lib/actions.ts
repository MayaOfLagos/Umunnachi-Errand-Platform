'use server';

import { z } from 'zod';
import { adminAction, unwrap } from '@/lib/actions';
import { announcementFormSchema, announcementPayloadSchema } from './schemas';
import type { AnnouncementRow } from './queries';

/**
 * Insert when `id` is absent, update otherwise — `admin_upsert_announcement` decides which.
 * Validation failures (title length, empty audience, `ends_at <= starts_at`) raise `P0001`
 * with a plain-English message that `adminAction` passes through verbatim.
 */
export const upsertAnnouncement = adminAction(
  'announcement.upsert',
  async (sb, input: z.infer<typeof announcementFormSchema>) => {
    const payload = announcementPayloadSchema.parse(input);
    return unwrap(
      await sb.rpc('admin_upsert_announcement', { _payload: payload }),
    ) as AnnouncementRow;
  },
  { schema: announcementFormSchema, revalidate: () => ['/announcements'] },
);

const activeSchema = z.object({ id: z.string().uuid(), active: z.boolean() });

export const setAnnouncementActive = adminAction(
  'announcement.set_active',
  async (sb, input: z.infer<typeof activeSchema>) =>
    unwrap(
      await sb.rpc('admin_set_announcement_active', { _id: input.id, _active: input.active }),
    ) as AnnouncementRow,
  { schema: activeSchema, revalidate: () => ['/announcements'] },
);

const deleteSchema = z.object({ id: z.string().uuid() });

export const deleteAnnouncement = adminAction(
  'announcement.delete',
  async (sb, input: z.infer<typeof deleteSchema>) => {
    unwrap(await sb.rpc('admin_delete_announcement', { _id: input.id }));
  },
  { schema: deleteSchema, revalidate: () => ['/announcements'] },
);
