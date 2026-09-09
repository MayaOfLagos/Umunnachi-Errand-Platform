'use server';

import { z } from 'zod';
import type { Database } from '@errand/db-types';
import { runnerAction, unwrap } from '@/lib/actions';

// `Database` has no exported `Json` alias, so it is pulled off a real jsonb
// column instead of duplicating the recursive type by hand.
type Json = Database['public']['Tables']['runners']['Row']['preferences'];

const themeSchema = z.object({ theme: z.enum(['light', 'dark', 'system']) });

/**
 * The only preference this screen offers, on purpose — `01-DESIGN.md` and the
 * task brief both say to keep this small. `runner_update_preferences` also
 * accepts `offer_sound`, `keep_screen_awake` and a reserved `auto_accept`, but
 * nobody has asked for those yet.
 */
export const setThemePreference = runnerAction(
  'preferences.theme',
  async (sb, input: z.infer<typeof themeSchema>) =>
    unwrap(
      await sb.rpc('runner_update_preferences', {
        _payload: { theme: input.theme } as unknown as Json,
      }),
    ),
  { schema: themeSchema, revalidate: ['/preferences'], allowSuspended: true },
);
