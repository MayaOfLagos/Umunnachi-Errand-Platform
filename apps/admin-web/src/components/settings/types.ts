import type { Database } from '@errand/db-types';

/**
 * One row of the settings list, with its open proposal if it has one.
 *
 * It lives here rather than in the settings route because two screens edit
 * settings now: /settings, and the referral programme card at the top of
 * /referrals, which edits the same `referral.*` keys through the same row and
 * the same dialog (admin-control U3). `key` is narrowed to `string` — the view
 * types it nullable, and a row without one is dropped when it is read.
 */
export type SettingRow = Database['public']['Views']['admin_settings_with_pending']['Row'] & {
  key: string;
};
