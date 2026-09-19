'use server';

/**
 * Every write on /settings and /feature-flags. All four go through
 * `adminAction` (admin gate + revalidate + plain-English errors) and then
 * through an `admin_*` RPC, which is what writes `audit_log` and, for a
 * dual-approval key, the `admin_settings_pending` row.
 *
 * The secret guard is enforced twice on purpose: here, so a crafted request
 * never reaches the database, and inside `admin_update_setting`, so nothing
 * else can either.
 */

import { z } from 'zod';
import { adminAction, ActionError, unwrap } from '@/lib/actions';
import { isReadOnlyKey, SECRET_KEY_PATTERN } from '@/components/settings/key-meta';
import { noteSchema, rejectionNoteSchema } from './schemas';

type Json = Parameters<typeof JSON.stringify>[0];

export type SettingWriteResult =
  | { status: 'applied'; key: string; value: unknown; updated_at?: string }
  | { status: 'unchanged'; key: string; value: unknown }
  | {
      status: 'pending';
      pending_id: string;
      key: string;
      current_value: unknown;
      proposed_value: unknown;
    }
  | { status: 'rejected'; pending_id: string; key: string };

const settingKey = z
  .string()
  .trim()
  .min(1, 'Which setting?')
  .max(120)
  .refine(
    (k) => !SECRET_KEY_PATTERN.test(k),
    'That key name looks like a credential. Secrets belong in .env, never in the settings table.',
  )
  // Mirrors `admin__read_only_setting`, so an operator is told why rather than
  // meeting `setting_read_only` from the database.
  .refine(
    (k) => !isReadOnlyKey(k),
    'That list is a code contract, not a setting: a feature exists only when code enforces it, so it changes with a migration. What each plan includes is on Subscription plans.',
  );

const updateSchema = z.object({
  key: settingKey,
  /** Already-validated JSON from the editor. */
  value: z.unknown(),
  note: noteSchema.optional(),
});

const approveSchema = z.object({ pendingId: z.string().uuid('Unknown proposal.') });

const rejectSchema = z.object({
  pendingId: z.string().uuid('Unknown proposal.'),
  note: rejectionNoteSchema,
});

const flagSchema = z.object({
  key: settingKey.refine(
    (k) => k.startsWith('features.'),
    'Only feature flags can be switched here.',
  ),
  enabled: z.boolean(),
});

const SETTINGS_PATHS = ['/settings', '/feature-flags'] as const;

/**
 * Save one setting. Returns `applied` for an ordinary key, `pending` when the
 * key needs a second admin, `unchanged` when the value did not actually move.
 */
export const updateSetting = adminAction(
  'setting.update',
  async (sb, input: z.infer<typeof updateSchema>) => {
    if (input.value === undefined) {
      throw new ActionError('No value was sent. Try the edit again.', 'invalid_input');
    }
    const result = unwrap(
      await sb.rpc('admin_update_setting', {
        _key: input.key,
        _value: input.value as Json,
        _note: input.note?.trim() ? input.note.trim() : undefined,
      }),
    );
    return result as unknown as SettingWriteResult;
  },
  { schema: updateSchema, revalidate: SETTINGS_PATHS },
);

/** Approve someone else's proposal. The RPC refuses if you proposed it. */
export const approveSetting = adminAction(
  'setting.approve',
  async (sb, input: z.infer<typeof approveSchema>) => {
    const result = unwrap(await sb.rpc('admin_approve_setting', { _pending_id: input.pendingId }));
    return result as unknown as SettingWriteResult;
  },
  { schema: approveSchema, revalidate: SETTINGS_PATHS },
);

/** Reject a proposal (or withdraw your own). The note is required. */
export const rejectSetting = adminAction(
  'setting.reject',
  async (sb, input: z.infer<typeof rejectSchema>) => {
    const result = unwrap(
      await sb.rpc('admin_reject_setting', { _pending_id: input.pendingId, _note: input.note }),
    );
    return result as unknown as SettingWriteResult;
  },
  { schema: rejectSchema, revalidate: SETTINGS_PATHS },
);

/**
 * Switch a feature flag. Writes the `features.*` setting (the source of truth)
 * and mirrors it into `feature_flags` (the rollout layer) in one transaction.
 */
export const setFeatureFlag = adminAction(
  'feature_flag.set',
  async (sb, input: z.infer<typeof flagSchema>) => {
    const result = unwrap(
      await sb.rpc('admin_set_feature_flag', { _key: input.key, _enabled: input.enabled }),
    );
    return result as unknown as SettingWriteResult;
  },
  { schema: flagSchema, revalidate: SETTINGS_PATHS },
);
