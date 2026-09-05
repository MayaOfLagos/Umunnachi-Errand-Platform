import type { NextRequest } from 'next/server';
import { updateSession } from '@errand/api-client/middleware';

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Skip Next.js internals, static assets, and public files
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|icons/).*)'],
};
