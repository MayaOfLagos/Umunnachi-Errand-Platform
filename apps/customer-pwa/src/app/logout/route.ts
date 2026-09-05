import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@errand/api-client/server';

/**
 * POST /logout — signs out the user and redirects home.
 * Called from a <form action="/logout" method="POST"> button.
 */
export async function POST(request: NextRequest) {
  const supabase = await createServerClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL('/login', request.url), { status: 303 });
}
