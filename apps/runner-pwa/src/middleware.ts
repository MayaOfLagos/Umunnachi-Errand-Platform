import type { NextRequest } from 'next/server';
import { updateSession } from '@errand/api-client/middleware';

// `/offline` is precached by the service worker and shown when the network is
// gone, so it has to render without a session. `/kit` is the component demo on
// mock data, open in development only.
const publicPaths = [
  '/login',
  '/auth',
  '/offline',
  ...(process.env.NODE_ENV !== 'production' ? ['/kit'] : []),
];

export async function middleware(request: NextRequest) {
  return updateSession(request, { requireRole: 'runner', publicPaths });
}

export const config = {
  // sw.js must never be redirected: a service worker served as a 307 to /login
  // fails registration outright, and silently.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons/).*)'],
};
