import { z } from 'zod';

/** Mirrors `app_role` — `admin_upsert_announcement` accepts any non-empty subset. */
export const AUDIENCE_ROLES = ['customer', 'runner', 'vendor_owner', 'admin'] as const;
export type AudienceRole = (typeof AUDIENCE_ROLES)[number];

export const announcementFormSchema = z
  .object({
    id: z.string().uuid().optional(),
    title: z
      .string()
      .trim()
      .min(1, 'Title is required')
      .max(120, 'Title must be 120 characters or fewer'),
    body_md: z
      .string()
      .trim()
      .min(1, 'Body is required')
      .max(5000, 'Body must be 5000 characters or fewer'),
    audience: z.array(z.enum(AUDIENCE_ROLES)).min(1, 'Pick at least one audience'),
    // datetime-local input strings ("2026-09-06T14:30"); converted to ISO on submit.
    starts_at: z.string().min(1, 'Start time is required'),
    ends_at: z.string().optional().or(z.literal('')),
    is_active: z.boolean(),
  })
  .refine((v) => !v.ends_at || new Date(v.ends_at) > new Date(v.starts_at), {
    message: 'End time must be after the start time',
    path: ['ends_at'],
  });

export type AnnouncementFormValues = z.infer<typeof announcementFormSchema>;

/** Payload sent to `admin_upsert_announcement` — ISO timestamps, `ends_at` nullable. */
export const announcementPayloadSchema = announcementFormSchema.transform((v) => ({
  id: v.id,
  title: v.title,
  body_md: v.body_md,
  audience: v.audience,
  starts_at: new Date(v.starts_at).toISOString(),
  ends_at: v.ends_at ? new Date(v.ends_at).toISOString() : null,
  is_active: v.is_active,
}));

export type AnnouncementPayload = z.infer<typeof announcementPayloadSchema>;
