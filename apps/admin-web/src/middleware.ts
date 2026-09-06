import type { NextRequest } from 'next/server';
import { updateSession } from '@errand/api-client/middleware';

export async function middleware(request: NextRequest) {
  return updateSession(request, { requireRole: 'admin' });
}

export const config = {
  // Skip Next internals and static files in /public (images, icons, manifest),
  // otherwise a signed-out visitor's asset requests get redirected to /login.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest)$).*)',
  ],
};
