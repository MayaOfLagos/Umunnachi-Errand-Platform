import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@errand/db-types';

// Service-role client — SERVER ONLY. Never import from client components.
// Bypasses RLS; use with care and only for privileged server operations.
export function createAdminClient(): SupabaseClient<Database> {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
