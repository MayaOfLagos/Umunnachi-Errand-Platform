import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from '@errand/db-types';
import type { AppRole } from './auth';

interface UpdateSessionOptions {
  /** Paths that don't require authentication. Default: ['/login', '/auth']. */
  publicPaths?: string[];
  /**
   * If set, users without this role are redirected to /unauthorized after login.
   * The check runs via a SQL function public.has_role(uid, role).
   */
  requireRole?: AppRole;
  /** Where to send unauthenticated users. Default: '/login'. */
  loginPath?: string;
  /** Where to send authenticated-but-not-authorized users. Default: '/unauthorized'. */
  unauthorizedPath?: string;
}

type CookieToSet = { name: string; value: string; options: CookieOptions };

/**
 * Middleware helper: refreshes the Supabase session on every request and
 * enforces auth + role rules. Use inside a Next.js middleware.ts:
 *
 *   export async function middleware(request: NextRequest) {
 *     return updateSession(request, { requireRole: 'runner' });
 *   }
 */
export async function updateSession(
  request: NextRequest,
  opts: UpdateSessionOptions = {},
): Promise<NextResponse> {
  const publicPaths = opts.publicPaths ?? ['/login', '/auth'];
  const loginPath = opts.loginPath ?? '/login';
  const unauthorizedPath = opts.unauthorizedPath ?? '/unauthorized';

  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    if (process.env.NODE_ENV !== 'production') {
      console.warn(
        '[updateSession] Supabase env vars missing — skipping auth. ' +
          'Copy .env.example to .env.local at the repo root and set ' +
          'NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY. ' +
          'See docs/QUICKSTART.md.',
      );
    }
    return response;
  }

  const supabase = createServerClient<Database>(
    supabaseUrl,
    supabaseKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Refresh the session — sets updated auth cookies on the response
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isPublic = publicPaths.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  // Not signed in + on a private path → redirect to login (preserve return path)
  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = loginPath;
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  }

  // Signed in + on the login page → redirect to home (avoid re-login loops)
  if (user && pathname.startsWith(loginPath)) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    url.searchParams.delete('next');
    return NextResponse.redirect(url);
  }

  // Role gating
  if (user && opts.requireRole && !isPublic) {
    // @ts-expect-error placeholder Database has no Functions; regenerate with `pnpm db:types`
    const { data: hasRole } = await supabase.rpc('has_role', {
      _user_id: user.id,
      _role: opts.requireRole,
    });
    if (!hasRole && pathname !== unauthorizedPath) {
      const url = request.nextUrl.clone();
      url.pathname = unauthorizedPath;
      return NextResponse.redirect(url);
    }
  }

  return response;
}
