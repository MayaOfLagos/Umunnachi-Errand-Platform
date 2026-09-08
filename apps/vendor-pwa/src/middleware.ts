import type { NextRequest } from 'next/server';
import { updateSession } from '@errand/api-client/middleware';

// `/kit` is the component demo with mock data; open in development only.
const publicPaths = ['/login', '/auth', ...(process.env.NODE_ENV !== 'production' ? ['/kit'] : [])];

export async function middleware(request: NextRequest) {
  return updateSession(request, { requireRole: 'vendor_owner', publicPaths });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|icons/|brand/).*)'],
};
