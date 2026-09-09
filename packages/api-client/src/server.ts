import { cache } from 'react';
import { createServerClient as create, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Route } from 'next';
import type { Database } from '@errand/db-types';
import type { AppRole } from './auth';

type CookieToSet = { name: string; value: string; options: CookieOptions };

function hasSupabaseEnv(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * The request's Supabase client. Wrapped in React `cache` so the ~77 call sites
 * across a single render share one instance instead of each re-reading the
 * cookie store and building another client. The cache lives for one request
 * only, so there is nothing to invalidate and nothing can go stale.
 */
export const createServerClient = cache(async function createServerClient(): Promise<
  ReturnType<typeof create<Database>>
> {
  const cookieStore = await cookies();
  return create<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // called from a Server Component — safe to ignore if middleware refreshes the session
          }
        },
      },
    },
  );
});

/**
 * Server helper: read the current user, or return null if not signed in.
 * Also returns null (with a dev-only warning) when Supabase env vars are
 * missing, so pages render an unauthenticated state instead of crashing.
 *
 * `auth.getUser()` verifies the JWT against the auth server, so this is a
 * network round-trip — `cache` collapses the layout's call and every page's
 * call into one per request.
 */
export const getUser = cache(async function getUser() {
  if (!hasSupabaseEnv()) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(
        '[getUser] Supabase env vars missing — treating as signed out. ' +
          'Set NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.',
      );
    }
    return null;
  }
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

/**
 * Server helper: require a signed-in user. Redirects to `loginPath` if not.
 * Use at the top of protected Server Components.
 */
export async function requireUser(loginPath = '/login') {
  const user = await getUser();
  if (!user) redirect(loginPath as Route);
  return user;
}

/**
 * Server helper: require a signed-in user with the given role. Redirects if not.
 * Uses the public.has_role SQL function (defined in the identity migration).
 */
export async function requireRole(role: AppRole, unauthorizedPath = '/unauthorized') {
  const user = await requireUser();
  const supabase = await createServerClient();
  const { data: ok } = await supabase.rpc('has_role', { _user_id: user.id, _role: role });
  if (!ok) redirect(unauthorizedPath as Route);
  return user;
}
