import { createBrowserClient as create } from '@supabase/ssr';
import type { Database } from '@errand/db-types';

// Return type inferred from @supabase/ssr — its SupabaseClient generic shape
// has a different arity than @supabase/supabase-js, so we pin the return here
// via ReturnType to satisfy TS2742 without hand-rolling a mismatched signature.
export function createBrowserClient(): ReturnType<typeof create<Database>> {
  return create<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}

/**
 * Call this before `.channel(...).subscribe()`, every time.
 *
 * The browser client opens its Realtime socket on the anon key and only
 * upgrades it on an auth-state change — which a server-rendered page never
 * fires, because the session arrived in a cookie. A channel joined before the
 * upgrade evaluates RLS with `auth.uid()` null, so every row is filtered out
 * before it leaves Supabase while the channel still reports `SUBSCRIBED`.
 * That was the state of every live subscription in the vendor, runner and
 * customer apps until the care build measured it (docs/care-build/04-FINDINGS,
 * vendor + runner agent).
 *
 * Returns true when a session was found and handed to Realtime.
 */
export async function realtimeReady(sb: ReturnType<typeof create<Database>>): Promise<boolean> {
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return false;
  await sb.realtime.setAuth(token);
  return true;
}
