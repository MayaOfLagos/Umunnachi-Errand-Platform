'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { ArrowLeftIcon } from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { signInWithPhone, verifyPhoneOtp } from '@errand/api-client/auth';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { OtpInput, PhoneInput } from '@/components/ahia/fields';
import { ErrandMark } from '@/components/ahia/logo';
import { Surface } from '@/components/ahia/surface';
import { SupportChannels } from '@/components/ahia/support-channels';
import { toast } from '@/components/ahia/toast';
import { formatPhone } from '@/lib/format';
import { hasSupportLinks, type SupportLinks } from '@/lib/support';

type Step = 'phone' | 'otp';

function friendlyAuthError(message: string): string {
  if (/phone_provider_disabled|Phone logins are disabled/i.test(message)) {
    return 'Phone sign-in is not switched on yet. Ask Errand support.';
  }
  if (/rate limit|too many/i.test(message)) return 'Too many tries. Wait a minute and try again.';
  if (/invalid|expired/i.test(message))
    return 'That code is wrong or has expired. Ask for a new one.';
  return message;
}

/**
 * Phone → OTP, the same flow as before, on the kit. The market-day line keeps the page
 * from feeling like a generic auth screen; the form itself is one surface, one job.
 *
 * The "need a stall?" line under the form offers only the support channels ops have set
 * (`support.*` settings, read by the page); with none set, the line is not drawn.
 */
export function LoginForm({ support }: { support: SupportLinks }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get('next') ?? '/';

  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('+234');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [supabase] = useState(() => createBrowserClient());

  const phoneValid = phone.replace(/\D/g, '').length >= 12;

  function submitPhone(e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    if (!phoneValid) {
      setError('Enter the full phone number, e.g. 801 234 5678.');
      return;
    }
    startTransition(async () => {
      const { error: err } = await signInWithPhone(supabase, phone);
      if (err) {
        setError(friendlyAuthError(err.message));
        return;
      }
      setStep('otp');
      toast.info('Code sent', {
        description: `We texted a 6-digit code to ${formatPhone(phone)}.`,
      });
    });
  }

  function submitOtp(code: string) {
    if (code.length !== 6 || pending) return;
    setError(null);
    startTransition(async () => {
      const { error: err } = await verifyPhoneOtp(supabase, phone, code);
      if (err) {
        setError(friendlyAuthError(err.message));
        setOtp('');
        return;
      }
      router.push(next as Route);
      router.refresh();
    });
  }

  return (
    <main className="pt-safe pb-safe mx-auto flex min-h-svh w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-6 flex flex-col gap-4">
        <ErrandMark className="size-10" />
        <div>
          <p className="text-meta">Errand for vendors</p>
          <h1 className="text-hero mt-1">Sign in to your stall</h1>
          <p className="text-body text-text-muted mt-2">
            {step === 'phone'
              ? "Enter your phone number and we'll text you a code."
              : `Enter the code we sent to ${formatPhone(phone)}.`}
          </p>
        </div>
      </div>

      <Surface as="section">
        {step === 'phone' ? (
          <form onSubmit={submitPhone} className="flex flex-col gap-5" noValidate>
            <Field data-invalid={error ? true : undefined}>
              <FieldLabel htmlFor="phone" className="text-[13.5px] font-medium">
                Phone number
              </FieldLabel>
              <PhoneInput
                id="phone"
                value={phone}
                onChange={setPhone}
                disabled={pending}
                autoFocus
                aria-invalid={Boolean(error)}
              />
              {error ? (
                <FieldError className="text-[12.5px]">{error}</FieldError>
              ) : (
                <FieldDescription className="text-[12.5px]">
                  The number your stall was registered with.
                </FieldDescription>
              )}
            </Field>
            <Button
              type="submit"
              size="lg"
              className="rounded-control h-12 w-full text-[15px] font-semibold"
              disabled={pending}
            >
              {pending && <Spinner />}
              {pending ? 'Sending code…' : 'Send code'}
            </Button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitOtp(otp);
            }}
            className="flex flex-col gap-5"
            noValidate
          >
            <Field data-invalid={error ? true : undefined}>
              <FieldLabel className="text-[13.5px] font-medium">6-digit code</FieldLabel>
              <OtpInput
                value={otp}
                onChange={setOtp}
                onComplete={submitOtp}
                disabled={pending}
                autoFocus
                aria-invalid={Boolean(error)}
              />
              {error ? (
                <FieldError className="text-[12.5px]">{error}</FieldError>
              ) : (
                <FieldDescription className="text-[12.5px]">
                  It expires in 5 minutes.
                </FieldDescription>
              )}
            </Field>
            <Button
              type="submit"
              size="lg"
              className="rounded-control h-12 w-full text-[15px] font-semibold"
              disabled={pending || otp.length !== 6}
            >
              {pending && <Spinner />}
              {pending ? 'Checking…' : 'Sign in'}
            </Button>
            <div className="flex items-center justify-between text-[13px]">
              <button
                type="button"
                className="rounded-control text-text-muted hover:text-text inline-flex items-center gap-1 font-medium"
                onClick={() => {
                  setStep('phone');
                  setOtp('');
                  setError(null);
                }}
                disabled={pending}
              >
                <ArrowLeftIcon className="size-3.5" />
                Change number
              </button>
              <button
                type="button"
                className="rounded-control text-accent font-medium hover:underline"
                onClick={() => submitPhone()}
                disabled={pending}
              >
                Send a new code
              </button>
            </div>
          </form>
        )}
      </Surface>

      {hasSupportLinks(support) && (
        <p className="text-text-faint mt-6 text-center text-[12.5px]">
          Need a stall on Errand? Listing is free (₦0 activation fee).{' '}
          <SupportChannels
            support={support}
            linkClassName="text-text-muted font-medium hover:underline"
          />
          .
        </p>
      )}
    </main>
  );
}
