'use server';

/**
 * The writes /settings and /feature-flags make that are not "save one setting".
 * Saving a setting lives in `components/settings/update-setting.ts`, because
 * the referral programme card on /referrals saves through the same editor.
 *
 * All of these go through `adminAction` (admin gate + revalidate + plain-English
 * errors) and then through an `admin_*` RPC, which is what writes `audit_log`
 * and, for a dual-approval key, the `admin_settings_pending` row.
 */

import { z } from 'zod';
import { adminAction, unwrap } from '@/lib/actions';
import { rejectionNoteSchema } from '@/components/settings/draft';
import {
  settingKeySchema,
  SETTINGS_PATHS,
  type SettingWriteResult,
} from '@/components/settings/update-setting';

const approveSchema = z.object({ pendingId: z.string().uuid('Unknown proposal.') });

const rejectSchema = z.object({
  pendingId: z.string().uuid('Unknown proposal.'),
  note: rejectionNoteSchema,
});

const flagSchema = z.object({
  key: settingKeySchema.refine(
    (k) => k.startsWith('features.'),
    'Only feature flags can be switched here.',
  ),
  enabled: z.boolean(),
});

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
