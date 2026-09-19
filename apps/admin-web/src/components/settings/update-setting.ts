'use server';

/**
 * Saving one setting.
 *
 * It lives beside the editor rather than in the settings route's `_lib`,
 * because two screens write settings: /settings, and the referral programme
 * card at the top of /referrals (admin-control U3). Both revalidate both
 * paths, so a change made on one is on the other before anybody looks.
 *
 * Two guards are enforced here as well as in `admin_update_setting`, so a
 * crafted request never reaches the database and an operator is told why in
 * plain English rather than meeting a Postgres error code:
 *
 *   - a key named like a credential (`admin__secret_shaped_key`), and
 *   - the three feature universes (`admin__read_only_setting`), which are a
 *     code contract: a feature exists only when code enforces it.
 */

import { z } from 'zod';
import { adminAction, ActionError, unwrap } from '@/lib/actions';
import { isReadOnlyKey, SECRET_KEY_PATTERN } from './key-meta';
import { noteSchema } from './draft';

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

export const settingKeySchema = z
  .string()
  .trim()
  .min(1, 'Which setting?')
  .max(120)
  .refine(
    (k) => !SECRET_KEY_PATTERN.test(k),
    'That key name looks like a credential. Secrets belong in .env, never in the settings table.',
  )
  .refine(
    (k) => !isReadOnlyKey(k),
    'That list is a code contract, not a setting: a feature exists only when code enforces it, so it changes with a migration. What each plan includes is on Subscription plans.',
  );

const updateSchema = z.object({
  key: settingKeySchema,
  /** Already-validated JSON from the editor. */
  value: z.unknown(),
  note: noteSchema.optional(),
});

/** Every screen a settings write can land on, so none of them goes stale. */
export const SETTINGS_PATHS = ['/settings', '/feature-flags', '/referrals'] as const;

/**
 * Save one setting. Returns `applied` for an ordinary key, `pending` when the
 * key needs a second admin, `unchanged` when the value did not actually move.
 *
 * An emptied setting arrives here as the empty string, never a JSON null:
 * PostgREST turns a JSON null into a SQL NULL and `admin_update_setting`
 * refuses one (`value_required`), so `null` could never clear a key.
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
