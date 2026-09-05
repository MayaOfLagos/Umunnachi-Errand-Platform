# Authentication

Phone-OTP auth via Supabase Auth. All four apps (Customer, Runner, Vendor, Admin) share the same flow — the only difference is which role each app requires.

## Flow at a glance

1. User types phone → `signInWithPhone(supabase, "+2348012345678")`
2. Supabase Auth generates a 6-digit OTP and calls our **Send SMS Hook** Edge Function
3. Edge Function routes the SMS: **Termii** in production, **console log** in dev (when `TERMII_API_KEY` is unset)
4. User types OTP → `verifyPhoneOtp(supabase, phone, code)` → session cookies set via `@supabase/ssr`
5. Middleware checks the session on every request; RSCs use `getUser()` / `requireUser()` / `requireRole()`

## App-role matrix

| App | Middleware call | Required role |
|---|---|---|
| Customer PWA | `updateSession(request)` | (none — any signed-in user) |
| Runner PWA | `updateSession(request, { requireRole: 'runner' })` | `runner` |
| Vendor PWA | `updateSession(request, { requireRole: 'vendor_owner' })` | `vendor_owner` |
| Admin Web | `updateSession(request, { requireRole: 'admin' })` | `admin` |

Users without the required role are redirected to `/unauthorized`, which offers a sign-out button.

## Dev testing without a Termii account

You don't need Termii keys to develop the auth flow. Two options:

### Option A — Supabase dashboard "Test OTPs" (recommended)

In **Authentication → Providers → Phone** on your Supabase project dashboard, add test phone numbers with fixed OTPs. Example:

| Phone | OTP |
|---|---|
| `+2348012345678` | `123456` |
| `+441234567890` | `654321` |

Supabase skips actually sending SMS for these numbers and always accepts the mapped OTP. Perfect for demos + integration tests.

### Option B — Read the OTP from Edge Function logs

If the `send-sms` hook is enabled but `TERMII_API_KEY` is unset, the hook logs each OTP to the Supabase Edge Function log. Open **Edge Functions → send-sms → Logs** in the dashboard, trigger a login, and copy the OTP from the log line:

```
[send-sms] TERMII_API_KEY not set. DEV OTP for +2348012345678: 486019
```

Do **not** ship a production project with this configuration — anyone reading your logs can log in as any user.

## Production wiring (Termii)

### 1. Deploy the Edge Function

```bash
supabase functions deploy send-sms --no-verify-jwt
```

(`--no-verify-jwt` is required because the Send SMS Hook is called by GoTrue with its own auth mechanism, not a user JWT.)

### 2. Set secrets

```bash
supabase secrets set \
  TERMII_API_KEY=<your-termii-key> \
  TERMII_SENDER_ID=Errand \
  SEND_SMS_HOOK_SECRET=<generate-with-openssl-rand-base64-32>
```

Get Termii credentials from https://accounts.termii.com/ (Sender ID must be pre-approved by Termii — apply in the dashboard).

### 3. Enable the hook in Supabase Dashboard

**Authentication → Hooks → Send SMS Hook**:
- **Type**: HTTPS
- **URL**: `https://<your-project-ref>.supabase.co/functions/v1/send-sms`
- **Secret**: paste the same value you set as `SEND_SMS_HOOK_SECRET`

Save. Every OTP request now goes through your Edge Function → Termii.

## Granting a role to a user

Users are automatically created in `auth.users` and `public.profiles` on their first OTP verification (via the `handle_new_user` trigger). Roles are separate — grant them via SQL:

```sql
-- Make a user a runner
INSERT INTO public.user_roles (user_id, role)
VALUES ('<user-uuid>', 'runner');

-- Bootstrap the first admin
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'admin' FROM public.profiles WHERE phone = '+2348012345678';
```

In production, build an admin page for role management. For pilot, direct SQL is fine.

## Client / server helper reference

All exports live at `@errand/api-client`:

### Client-side (browser)

```ts
import { createBrowserClient } from '@errand/api-client/browser';
import { signInWithPhone, verifyPhoneOtp, signOut } from '@errand/api-client/auth';

const supabase = createBrowserClient();
await signInWithPhone(supabase, '+2348012345678');
await verifyPhoneOtp(supabase, '+2348012345678', '123456');
await signOut(supabase);
```

### Server-side (RSC / Route Handlers)

```ts
import { getUser, requireUser, requireRole } from '@errand/api-client/server';

// Optional user
const user = await getUser();

// Redirects to /login if not signed in
const user = await requireUser();

// Redirects to /unauthorized if not a runner
const user = await requireRole('runner');
```

### Middleware

```ts
// apps/<app>/src/middleware.ts
import { updateSession } from '@errand/api-client/middleware';

export async function middleware(request) {
  return updateSession(request, { requireRole: 'runner' });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.json|icons/).*)'],
};
```

## Files created for this feature

| File | Purpose |
|---|---|
| `packages/api-client/src/auth.ts` | `signInWithPhone`, `verifyPhoneOtp`, `signOut` |
| `packages/api-client/src/server.ts` | `getUser`, `requireUser`, `requireRole` |
| `packages/api-client/src/middleware.ts` | `updateSession` — session refresh + auth/role gating |
| `packages/ui/src/components/phone-input.tsx` | Country-code dropdown + national number field |
| `packages/ui/src/components/otp-input.tsx` | 6-box OTP input with paste + auto-advance |
| `supabase/functions/send-sms/index.ts` | Send SMS Hook — Termii + dev fallback |
| `apps/*/src/middleware.ts` | Per-app auth middleware (with role gate) |
| `apps/*/src/app/login/page.tsx` | Phone → OTP flow |
| `apps/*/src/app/logout/route.ts` | POST logout endpoint |
| `apps/*/src/app/unauthorized/page.tsx` | Wrong-role screen (runner/vendor/admin apps) |

## Known limitations & TODOs

- **Signup**: currently anyone with a valid phone can create an account. Runner/vendor/admin apps then require the user to already have that role — meaning the "sign up" step for those roles is out-of-band (ops team runs SQL). Post-pilot: build a runner onboarding flow that collects vehicle + bank + KYC docs and creates the role after approval.
- **Session revocation**: signing out invalidates the local session cookies but not the Supabase refresh token globally. For "log out all devices" build a route handler that calls `supabase.auth.admin.signOut(userId, 'global')` via the service-role client.
- **Rate limiting**: Supabase applies its default rate limits to `signInWithOtp` (typically 30/hour per IP + phone). If you need stricter limits, add a check in the Send SMS Hook against a Redis counter before routing to Termii.
- **Diaspora payer login**: same flow — the country-code dropdown supports +44/+1/+61/+353. When we ship Diaspora Mode, the payer signs in with their home-country phone.
