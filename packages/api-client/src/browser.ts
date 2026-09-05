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
