/**
 * The shape and the guards a settings write shares.
 *
 * Deliberately NOT a `'use server'` module: such a module may export nothing
 * but async functions, and Next refuses to build one that exports a schema or a
 * constant ("Server Actions must be async functions"). The action itself lives
 * in `update-setting.ts`; everything around it lives here, where the settings
 * page's other actions can import it too.
 */

import { z } from 'zod';
import { isReadOnlyKey, SECRET_KEY_PATTERN } from './key-meta';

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

/**
 * Two guards enforced here as well as in `admin_update_setting`, so a crafted
 * request never reaches the database and an operator is told why in plain
 * English rather than meeting a Postgres error code:
 *
 *   - a key named like a credential (`admin__secret_shaped_key`), and
 *   - the three feature universes (`admin__read_only_setting`), which are a
 *     code contract: a feature exists only when code enforces it.
 */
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

/** Every screen a settings write can land on, so none of them goes stale. */
export const SETTINGS_PATHS = ['/settings', '/feature-flags', '/referrals'] as const;
