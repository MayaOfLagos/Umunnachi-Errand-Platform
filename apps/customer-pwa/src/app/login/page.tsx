'use client';

import { Suspense, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { Button, PhoneInput, OtpInput, Card } from '@errand/ui';
import { createBrowserClient } from '@errand/api-client/browser';
import { signInWithPhone, verifyPhoneOtp } from '@errand/api-client/auth';

type Step = 'phone' | 'otp';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get('next') ?? '/';

  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('+234');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const supabase = createBrowserClient();

  function submitPhone() {
    setError(null);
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
    });
  }

  function submitOtp(code: string) {
    setError(null);
    startTransition(async () => {
      const { error: err } = await verifyPhoneOtp(supabase, phone, code);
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
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
      <div className="mb-6">
        <h1 className="mb-2 font-display text-3xl font-bold text-gray-900">
          {step === 'phone' ? 'Sign in' : 'Enter code'}
        </h1>
        <p className="text-gray-500">
          {step === 'phone'
            ? "We'll text you a 6-digit code • Anyị ga-eziga koodu"
            : `Sent to ${phone}`}
        </p>
      </div>

      <Card className="p-6">
        {step === 'phone' ? (
          <>
            <label className="mb-2 block text-sm font-semibold text-gray-700">
              Phone number • Nọmba ekwentị
            </label>
            <PhoneInput value={phone} onChange={setPhone} disabled={pending} className="mb-4" />
            {error && <p className="mb-4 text-sm text-red-600">{error}</p>}
            <Button
              variant="primary"
              className="w-full"
              onClick={submitPhone}
              disabled={pending}
            >
              {pending ? 'Sending…' : 'Send code • Zipu koodu'}
            </Button>
          </>
        ) : (
          <>
            <label className="mb-4 block text-sm font-semibold text-gray-700">
              6-digit code • Koodu digit isii
            </label>
            <div className="mb-4 flex justify-center">
              <OtpInput
                value={otp}
                onChange={setOtp}
                autoFocus
                disabled={pending}
                onComplete={submitOtp}
              />
            </div>
            {error && <p className="mb-4 text-center text-sm text-red-600">{error}</p>}
            <Button
              variant="primary"
              className="w-full"
              onClick={() => submitOtp(otp)}
              disabled={pending || otp.length !== 6}
            >
              {pending ? 'Verifying…' : 'Verify • Nyochaa'}
            </Button>
            <button
              type="button"
              className="mt-4 block w-full text-center text-sm font-semibold text-gray-500 hover:text-brand-orange"
              onClick={() => {
                setStep('phone');
                setOtp('');
                setError(null);
              }}
              disabled={pending}
            >
              ← Change number
            </button>
          </>
        )}
      </Card>
    </main>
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
