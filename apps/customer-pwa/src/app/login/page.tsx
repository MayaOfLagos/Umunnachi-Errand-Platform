'use client';

/**
 * The front door.
 *
 * Phone is the only way in and the only way an account is created — social and
 * email are shortcuts a customer opens later from their own settings, never a
 * second signup path. See docs/checkout-build and the auth plan: an unlinked
 * Google identity is a mistake to refuse, not a new customer.
 *
 * Restyled onto the customer palette. The first version used generic Tailwind
 * greys (`text-gray-900`, `text-gray-500`) while the rest of the app uses the
 * `ink` scale, and one class — `hover:text-brand-orange` — was not defined in
 * this app's config at all, so it silently did nothing.
 */

import { Suspense, useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { Sparkles, ShieldCheck, ArrowLeft } from 'lucide-react';
import { Button, PhoneInput, OtpInput } from '@errand/ui';
import { createBrowserClient } from '@errand/api-client/browser';
import { signInWithPhone, verifyPhoneOtp } from '@errand/api-client/auth';

type Step = 'phone' | 'otp';

const AUTH_ERRORS: Record<string, string> = {
  not_linked:
    'That Google account is not connected to an Errand account yet. Sign in with your phone, then connect it under Profile.',
  cancelled: 'Sign-in was cancelled.',
  no_code: 'That sign-in link was incomplete. Try again.',
  exchange_failed: 'That sign-in link has expired. Try again.',
};

/** How long before "Resend code" becomes tappable again. */
const RESEND_SECONDS = 45;

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get('next') ?? '/';

  // Set by /auth/callback when an OAuth attempt was refused. The important one
  // is `not_linked`: a Google account that belongs to no Errand account. The
  // wording has to send them somewhere rather than just saying no, because the
  // fix is a thing they can do — sign in by phone, then link it in settings.
  const authError = searchParams.get('auth_error');

  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('+234');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(AUTH_ERRORS[authError ?? ''] ?? null);
  const [sentNote, setSentNote] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Seeded at 0 and started in an effect, never from Date.now() during render —
  // a countdown seeded while rendering gives the server and the client two
  // different numbers and React discards the whole tree.
  const [cooldown, setCooldown] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const supabase = createBrowserClient();

  useEffect(() => {
    if (cooldown <= 0) return;
    timer.current = setInterval(() => setCooldown((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [cooldown > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = useCallback(
    (resend = false) => {
      setError(null);
      setSentNote(null);
      startTransition(async () => {
        if (phone.replace(/\D/g, '').length < 10) {
          setError('Enter a valid phone number');
          return;
        }
        const { error: err } = await signInWithPhone(supabase, phone);
        if (err) {
          setError(err.message);
          return;
        }
        setStep('otp');
        setCooldown(RESEND_SECONDS);
        if (resend) setSentNote('New code sent');
      });
    },
    [phone, supabase],
  );

  function submitOtp(code: string) {
    setError(null);
    startTransition(async () => {
      const { error: err } = await verifyPhoneOtp(supabase, phone, code);
      if (err) {
        setError(err.message);
        setOtp('');
        return;
      }
      // Claim the customer role, and never wait for it. Only the seed and an
      // admin grant `user_roles`, so somebody who signs up today has no role
      // and therefore no referral code — the trigger that mints one fires on
      // becoming a customer. `customer_claim_role` is idempotent and writes
      // nothing for a rider or a vendor owner, so calling it on every sign-in
      // is free. It is fire-and-forget on purpose: a customer who has just
      // typed a six-digit code should be inside the app, not watching a
      // spinner for a row they will never see.
      // `.then(ok, fail)` rather than `.catch`: a PostgREST builder is a
      // thenable, not a Promise, and it resolves with an `error` field instead
      // of rejecting — the second arm is only there for a dropped connection.
      supabase.rpc('customer_claim_role').then(
        () => {},
        () => {},
      );
      router.push(next as Route);
      router.refresh();
    });
  }

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center px-5 py-10">
      {/* The mark. Same lockup as the app's own header, so the front door and
          the inside of the house agree. */}
      <div className="mb-8 flex flex-col items-center text-center">
        <span className="shadow-glow mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 text-white">
          <Sparkles className="h-6 w-6" strokeWidth={2.2} />
        </span>
        <span className="font-display text-display-lg text-ink font-bold tracking-tight">
          Errand
        </span>
        <p className="text-caption text-ink-faint mt-1 font-semibold uppercase tracking-[0.18em]">
          Umunnachi
        </p>
      </div>

      <div className="mb-5 text-center">
        <h1 className="font-display text-display-xl text-ink font-bold">
          {step === 'phone' ? 'Sign in' : 'Enter your code'}
        </h1>
        <p className="text-body-sm text-ink-muted mt-1.5">
          {step === 'phone' ? (
            <>
              We&apos;ll text you a 6-digit code
              <span className="text-ink-faint"> &middot; Anyị ga-eziga koodu</span>
            </>
          ) : (
            <>
              Sent to <span className="text-ink font-semibold">{phone}</span>
            </>
          )}
        </p>
      </div>

      <div className="rounded-xl2 shadow-soft border-ink/5 border bg-white p-5">
        {step === 'phone' ? (
          <>
            <label className="text-body-sm text-ink-soft mb-2 block font-semibold">
              Phone number{' '}
              <span className="text-ink-faint font-normal">&middot; Nọmba ekwentị</span>
            </label>
            <PhoneInput value={phone} onChange={setPhone} disabled={pending} className="mb-3" />
            {error && <ErrorNote>{error}</ErrorNote>}
            <Button
              variant="primary"
              className="mt-1 w-full"
              onClick={() => send()}
              disabled={pending}
            >
              {pending ? 'Sending…' : 'Send code · Zipu koodu'}
            </Button>
          </>
        ) : (
          <>
            <label className="text-body-sm text-ink-soft mb-3 block text-center font-semibold">
              6-digit code{' '}
              <span className="text-ink-faint font-normal">&middot; Koodu digit isii</span>
            </label>
            <div className="mb-3 flex justify-center">
              {/* Six 48px boxes and five 8px gaps want 328px; the card leaves
                  240 at 320px wide, and an `<input>` will not shrink past its
                  intrinsic width, so the row ran off both edges of the screen
                  and the document scrolled sideways. The boxes share the row
                  instead, up to their natural size. A class on our own element:
                  `OtpInput` is shared with the vendor app. */}
              <OtpInput
                value={otp}
                onChange={setOtp}
                autoFocus
                disabled={pending}
                onComplete={submitOtp}
                className="w-full max-w-[328px] [&>input]:min-w-0 [&>input]:flex-1"
              />
            </div>
            {error && <ErrorNote center>{error}</ErrorNote>}
            {!error && sentNote && (
              <p className="text-body-sm mb-3 text-center font-medium text-emerald-600">
                {sentNote}
              </p>
            )}
            <Button
              variant="primary"
              className="w-full"
              onClick={() => submitOtp(otp)}
              disabled={pending || otp.length !== 6}
            >
              {pending ? 'Verifying…' : 'Verify · Nyochaa'}
            </Button>

            {/* A code that never arrives is the commonest failure on Nigerian
                networks, and the first version gave no way out of it. */}
            <button
              type="button"
              onClick={() => send(true)}
              disabled={pending || cooldown > 0}
              className="text-body-sm text-ink-muted mt-4 block h-11 w-full text-center font-semibold enabled:hover:text-orange-600 disabled:cursor-default"
            >
              {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
            </button>
          </>
        )}
      </div>

      {step === 'otp' ? (
        <button
          type="button"
          onClick={() => {
            setStep('phone');
            setOtp('');
            setError(null);
            setSentNote(null);
          }}
          disabled={pending}
          className="text-body-sm text-ink-muted hover:text-ink mt-5 inline-flex h-11 items-center justify-center gap-1.5 self-center font-semibold"
        >
          <ArrowLeft className="h-4 w-4" />
          Use a different number
        </button>
      ) : (
        // The shield was a flex item beside a two-line centred paragraph, so it
        // sat level with the gap between the lines and left the block looking
        // knocked out of true at every width under 430. Inline, it reads as the
        // first word of the sentence.
        <p className="text-caption text-ink-faint mx-auto mt-6 max-w-xs text-center">
          <ShieldCheck className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
          Your number is only used to sign you in and reach you about an order.
        </p>
      )}
    </main>
  );
}

function ErrorNote({ children, center }: { children: React.ReactNode; center?: boolean }) {
  return (
    <p
      role="alert"
      className={`text-body-sm mb-3 rounded-lg bg-red-50 px-3 py-2 font-medium text-red-700 ${
        center ? 'text-center' : ''
      }`}
    >
      {children}
    </p>
  );
}

export default function LoginPage() {
  // Suspense boundary is required around useSearchParams for prerender to succeed.
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
