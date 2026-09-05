import type { NextRequest } from 'next/server';
import { updateSession } from '@errand/api-client/middleware';

export async function middleware(request: NextRequest) {
  return updateSession(request, { requireRole: 'runner' });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|icons/).*)'],
};
