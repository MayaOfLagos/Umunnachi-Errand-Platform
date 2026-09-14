import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@errand/api-client/server';

/**
 * GET /auth/callback — where an OAuth redirect lands.
 *
 * Two jobs. Exchange the PKCE code for a session, and then refuse the one case
 * that would quietly break the account model: a Google identity that belongs to
 * nobody.
 *
 * THE MODEL. Every Errand account is created by phone and keyed to a phone.
 * Google and email are doors into an account that already exists and has
 * explicitly opened them, from the customer's own settings. Social signs a
 * customer IN; it can never sign them UP.
 *
 * Supabase does not work that way by default. `handle_new_user` builds a
 * profile from `new.phone`, an OAuth sign-in carries none, so an unlinked tap
 * mints a second user with an empty wallet, no orders and no addresses — while
 * the customer's real account sits untouched behind their phone number. There
 * is no setting that disables signup for one provider, and nothing can know who
 * the person is until Google answers, so it cannot be stopped at the button.
 *
 * The callback is therefore the gate, and this file has to exist before the
 * Google button ships rather than after.
 */

/** How recently a user must have been created to count as "minted by this tap". */
const JUST_CREATED_MS = 2 * 60 * 1000;

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = url.searchParams.get('next') ?? '/';

  // The provider refused, or the customer backed out of the consent screen.
  const providerError = url.searchParams.get('error');
  if (providerError) {
    return redirectToLogin(request, 'cancelled');
  }

  if (!code) {
    return redirectToLogin(request, 'no_code');
  }

  const supabase = await createServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return redirectToLogin(request, 'exchange_failed');
  }

  const user = data.user;

  // The gate. A customer who linked Google from their settings always has a
  // phone, because the account was created by phone in the first place. No
  // phone means this identity was not linked to anything and GoTrue has just
  // minted an account for it.
  const hasPhone = Boolean(user.phone);
  const createdAt = user.created_at ? Date.parse(user.created_at) : 0;
  const justCreated = createdAt > 0 && Date.now() - createdAt < JUST_CREATED_MS;

  if (!hasPhone) {
    // Sign the orphan session out so the browser is not left holding a session
    // for an account that is about to be treated as invalid.
    await supabase.auth.signOut();

    // Deliberately NOT deleted here. Removing an auth user is irreversible and
    // this check is a heuristic — a future account shape without a phone, or a
    // clock skew on `created_at`, would make it delete a real customer. An
    // orphan row is untidy; deleting the wrong one is unrecoverable. They are
    // identifiable later as a profile with no phone and no orders, which is a
    // cleanup job someone can review before it runs.
    console.warn(
      `[auth/callback] refused an unlinked OAuth identity: user ${user.id}` +
        `${justCreated ? ' (created by this attempt)' : ' (pre-existing, no phone)'}`,
    );

    return redirectToLogin(request, 'not_linked');
  }

  // Same claim as the login page makes after an OTP: a signed-in customer with
  // no role has no referral code, and the trigger that mints one fires on the
  // role. Idempotent, writes nothing for a rider or a vendor owner, and never
  // allowed to hold up the redirect — an account that cannot claim its role is
  // still an account that just signed in successfully.
  try {
    await supabase.rpc('customer_claim_role');
  } catch {
    // Logged and ignored: see above.
  }

  return NextResponse.redirect(new URL(next, request.url));
}

function redirectToLogin(request: NextRequest, reason: string) {
  const to = new URL('/login', request.url);
  to.searchParams.set('auth_error', reason);
  return NextResponse.redirect(to);
}
