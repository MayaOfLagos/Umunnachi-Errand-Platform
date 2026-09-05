import type { SupabaseClient } from '@supabase/supabase-js';

export type AppRole = 'customer' | 'runner' | 'vendor_owner' | 'admin';

// These helpers only touch `.auth.*` methods which are schema-agnostic, so we
// accept any SupabaseClient. Constraining the generic here caused mismatches
// with @supabase/ssr's tighter 5-generic SupabaseClient signature.
type AnySupabaseClient = SupabaseClient<any, any, any>;

/**
 * Send an SMS OTP to `phone` (E.164 format, e.g. "+2348012345678").
 * Used by Customer / Runner / Vendor PWAs. Supabase Auth calls the send_sms
 * hook which routes to Termii in prod or logs to the Edge Function console
 * in dev.
 */
export async function signInWithPhone(
  supabase: AnySupabaseClient,
  phone: string,
): Promise<{ error: Error | null }> {
  const { error } = await supabase.auth.signInWithOtp({
    phone,
    options: { shouldCreateUser: true },
  });
  return { error };
}

/**
 * Verify the 6-digit code the user typed. On success, Supabase sets the
 * session cookies (via @supabase/ssr) and the client is authenticated.
 */
export async function verifyPhoneOtp(
  supabase: AnySupabaseClient,
  phone: string,
  token: string,
): Promise<{ error: Error | null }> {
  const { error } = await supabase.auth.verifyOtp({
    phone,
    token,
    type: 'sms',
  });
  return { error };
}

/**
 * Email + password sign-in. Used by Admin Web only — ops staff are internal,
 * don't need SMS, and accounts are provisioned via `pnpm admin:create` rather
 * than self-signup. No SMS provider required.
 */
export async function signInWithPassword(
  supabase: AnySupabaseClient,
  email: string,
  password: string,
): Promise<{ error: Error | null }> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return { error };
}

export async function signOut(supabase: AnySupabaseClient): Promise<void> {
  await supabase.auth.signOut();
}
