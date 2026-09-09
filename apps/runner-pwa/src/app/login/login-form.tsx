'use client';

import { useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { createBrowserClient } from '@errand/api-client/browser';
import { signInWithPhone, verifyPhoneOtp } from '@errand/api-client/auth';
import { Field, FieldError, FieldHint, Input, Label } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { PrimaryAction } from '@/components/oso/primary-action';
import { Card } from '@/components/oso/surface';

type Step = 'phone' | 'otp';

/**
 * Phone plus a one-time code — the same auth the customer app uses, because a
 * rider has a phone number and very often no email address.
 *
 * Both inputs are `inputMode="numeric"` with the right `autoComplete`, so
 * Android offers the SMS code straight from the notification and a rider never
 * has to leave the app to read it. The code field is `one-time-code`, which is
 * what makes that work; it is not decoration.
 */
export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get('next') ?? '/';

  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('+234');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  /**
   * Built on demand, not during render. `createBrowserClient()` throws outright
   * when the Supabase env vars are missing, and doing that in the component body
   * takes the whole sign-in screen down with it — a rider on a misconfigured
   * build gets a blank page instead of a form and a readable error. Deferring it
   * to the moment a button is pressed keeps the page up and puts the failure
   * where it can be shown.
   */
  function client() {
    return createBrowserClient();
  }

  function submitPhone() {
    setError(null);
    startTransition(async () => {
      if (phone.replace(/\D/g, '').length < 10) {
        setError('That does not look like a full phone number.');
        return;
      }
      const { error: err } = await signInWithPhone(client(), phone);
      if (err) {
        setError(err.message);
        return;
      }
      setStep('otp');
    });
  }

  function submitOtp(code: string) {
    setError(null);
    startTransition(async () => {
      const { error: err } = await verifyPhoneOtp(client(), phone, code);
      if (err) {
        setError(err.message);
        setOtp('');
        return;
      }
      router.push(next as Route);
      router.refresh();
    });
  }

  return (
    <>
      <header className="mb-5">
        <h1 className="text-status text-ink">Ọsọ</h1>
        <p className="text-ink-2 mt-1.5 text-[15px]">
          {step === 'phone'
            ? 'Sign in with your phone to start taking jobs.'
            : `We sent a 6-digit code to ${phone}.`}
        </p>
      </header>

      <Card className="flex flex-col gap-4">
        {step === 'phone' ? (
          <>
            <Field>
              <Label htmlFor="phone">Phone number · Nọmba ekwentị</Label>
              <Input
                id="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                autoFocus
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submitPhone()}
                disabled={pending}
                placeholder="+234 801 234 5678"
              />
              <FieldHint>The number your bike is registered against.</FieldHint>
            </Field>
            {error && <FieldError>{error}</FieldError>}
            <PrimaryAction onClick={submitPhone} pending={pending} pendingLabel="Sending the code…">
              Send code · Zipu koodu
            </PrimaryAction>
          </>
        ) : (
          <>
            <Field>
              <Label htmlFor="otp">6-digit code · Koodu dijit isii</Label>
              <Input
                id="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                value={otp}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setOtp(v);
                  if (v.length === 6) submitOtp(v);
                }}
                disabled={pending}
                placeholder="000000"
                className="text-center text-[24px] font-semibold tracking-[0.5em]"
              />
              <FieldHint>It arrives by SMS in a few seconds.</FieldHint>
            </Field>
            {error && <FieldError>{error}</FieldError>}
            <PrimaryAction
              onClick={() => submitOtp(otp)}
              disabled={otp.length !== 6}
              pending={pending}
              pendingLabel="Checking…"
            >
              Verify · Nyochaa
            </PrimaryAction>
            <Button
              variant="ghost"
              block
              disabled={pending}
              onClick={() => {
                setStep('phone');
                setOtp('');
                setError(null);
              }}
            >
              Use a different number
            </Button>
          </>
        )}
      </Card>
    </>
  );
}
