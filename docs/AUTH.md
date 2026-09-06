# Authentication

Two auth methods, chosen by who the user is:

| Method | Apps | Why |
|---|---|---|
| **Phone OTP** (SMS) | Customer, Runner, Vendor | Nigerian users live on their phones; no email habit. Diaspora payers use their home-country number. |
| **Email + password** | Admin | Internal ops tool. No SMS provider needed. Accounts are provisioned by an existing admin, never self-signup. |

Both land in the same `auth.users` → `profiles` → `user_roles` model. The middleware and `requireRole()` helpers don't care which method was used.

## Phone OTP flow (Customer / Runner / Vendor)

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

## Admin: email + password

Admin Web uses `signInWithPassword(supabase, email, password)`. No SMS provider, no OTP, no dashboard test-number config.

### Provisioning an admin

Never through the UI — there's no signup form. Use the script, which reads the service-role key from `.env.local`:

```bash
pnpm admin:create --email ops@errand.ng --password 'a-strong-password' --name "Chidinma Eze"
```

It creates the `auth.users` row (email pre-confirmed), lets the `handle_new_user` trigger create the profile, then grants `admin` in `user_roles`. Idempotent — re-running on an existing email just ensures the role.

Sign in at `http://localhost:3003/login`. If you land on `/unauthorized`, the role grant didn't stick — re-run the script.

### Locking down email signup in production

`[auth.email] enable_signup` in `supabase/config.toml` (and the matching toggle in the dashboard) controls whether the public `signUp()` endpoint accepts email accounts. Set it to **false** in production so only the service-role script can mint admin accounts. The phone-OTP signup path for the other three apps is governed separately by `[auth.sms] enable_signup`.

## Dev testing phone OTP without a Termii account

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

## Granting runner / vendor roles

Phone-OTP users are auto-created in `auth.users` and `public.profiles` on first sign-in (via the `handle_new_user` trigger). Roles are separate — grant runner and vendor_owner via SQL for now:

```sql
-- Make a user a runner
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'runner' FROM public.profiles WHERE phone = '+2348012345678';
```

Admin roles go through `pnpm admin:create` (above), not SQL. The `/roles` admin page (ADMIN-SPEC.md) will replace both paths post-pilot.

## Client / server helper reference

All exports live at `@errand/api-client`:

### Client-side (browser)

```ts
import { createBrowserClient } from '@errand/api-client/browser';
import {
  signInWithPhone,
  verifyPhoneOtp,
  signInWithPassword,
  signOut,
} from '@errand/api-client/auth';

const supabase = createBrowserClient();

// Customer / Runner / Vendor
await signInWithPhone(supabase, '+2348012345678');
await verifyPhoneOtp(supabase, '+2348012345678', '123456');

// Admin
await signInWithPassword(supabase, 'ops@errand.ng', 'password');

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
| `packages/api-client/src/auth.ts` | `signInWithPhone`, `verifyPhoneOtp`, `signInWithPassword`, `signOut` |
| `packages/api-client/src/server.ts` | `getUser`, `requireUser`, `requireRole` |
| `packages/api-client/src/middleware.ts` | `updateSession` — session refresh + auth/role gating |
| `packages/ui/src/components/phone-input.tsx` | Country-code dropdown + national number field |
| `packages/ui/src/components/otp-input.tsx` | 6-box OTP input with paste + auto-advance |
| `supabase/functions/send-sms/index.ts` | Send SMS Hook — Termii + dev fallback |
| `scripts/create-admin.mjs` | `pnpm admin:create` — provision admin via Admin API + grant role |
| `apps/*/src/middleware.ts` | Per-app auth middleware (with role gate) |
| `apps/{customer,runner,vendor}-pwa/src/app/login/page.tsx` | Phone → OTP flow |
| `apps/admin-web/src/app/login/page.tsx` + `components/login-form.tsx` | shadcn `login-04` block as shipped, wired to email + password sign-in (submit handler, controlled inputs, error line only) |
| `apps/*/src/app/logout/route.ts` | POST logout endpoint |
| `apps/*/src/app/unauthorized/page.tsx` | Wrong-role screen (runner/vendor/admin apps) |

## Known limitations & TODOs

- **Signup**: currently anyone with a valid phone can create an account. Runner/vendor/admin apps then require the user to already have that role — meaning the "sign up" step for those roles is out-of-band (ops team runs SQL). Post-pilot: build a runner onboarding flow that collects vehicle + bank + KYC docs and creates the role after approval.
- **Session revocation**: signing out invalidates the local session cookies but not the Supabase refresh token globally. For "log out all devices" build a route handler that calls `supabase.auth.admin.signOut(userId, 'global')` via the service-role client.
- **Rate limiting**: Supabase applies its default rate limits to `signInWithOtp` (typically 30/hour per IP + phone). If you need stricter limits, add a check in the Send SMS Hook against a Redis counter before routing to Termii.
- **Diaspora payer login**: same flow — the country-code dropdown supports +44/+1/+61/+353. When we ship Diaspora Mode, the payer signs in with their home-country phone.
