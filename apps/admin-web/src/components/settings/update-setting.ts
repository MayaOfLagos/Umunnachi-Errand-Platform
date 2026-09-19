'use server';

/**
 * Saving one setting.
 *
 * It lives beside the editor rather than in the settings route's `_lib`,
 * because two screens write settings: /settings, and the referral programme
 * card at the top of /referrals (admin-control U3). Both revalidate both paths,
 * so a change made on one is on the other before anybody looks.
 *
 * A `'use server'` module may export nothing but async functions, so the schema,
 * the guards and the result shape are in `setting-write.ts` next door.
 */

import { z } from 'zod';
import { adminAction, ActionError, unwrap } from '@/lib/actions';
import { noteSchema } from './draft';
import { settingKeySchema, SETTINGS_PATHS, type SettingWriteResult } from './setting-write';

type Json = Parameters<typeof JSON.stringify>[0];

const updateSchema = z.object({
  key: settingKeySchema,
  /** Already-validated JSON from the editor. */
  value: z.unknown(),
  note: noteSchema.optional(),
});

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
