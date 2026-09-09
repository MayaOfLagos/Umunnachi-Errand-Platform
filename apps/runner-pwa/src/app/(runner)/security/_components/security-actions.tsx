'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import { LogOutIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldHint, Input, Label } from '@/components/ui/input';
import { Card, CardHeader, CardMeta, CardTitle } from '@/components/oso/surface';
import { ConfirmDrawer } from '@/components/oso/confirm-drawer';
import { toast } from '@/components/oso/toast';
import { formatPhone } from '@/lib/format';
import {
  confirmPhoneChange,
  requestPhoneChange,
  signOutEverywhere,
} from '@/app/(runner)/security/_lib/actions';

/**
 * Two-step phone change: GoTrue texts a code to the new number, and the
 * number on file only moves once that code is confirmed. `profiles.phone`
 * mirrors this rider's login identity, so this is the only place it may
 * change — `runner_update_profile` refuses a `phone` key outright.
 */
export function PhoneChangeCard({ currentPhone }: { currentPhone: string | null }) {
  const router = useRouter();
  const [step, setStep] = React.useState<'idle' | 'code'>('idle');
  const [phone, setPhone] = React.useState('+234');
  const [otp, setOtp] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  function submitPhone(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await requestPhoneChange({ phone });
      if (!res.ok) {
        setError(res.error);
        toast.error('Could not send the code', { description: res.error });
        return;
      }
      toast.success('Code sent', {
        description: `We texted a 6-digit code to ${formatPhone(phone)}.`,
      });
      setStep('code');
    });
  }

  function submitCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await confirmPhoneChange({ phone, token: otp });
      if (!res.ok) {
        setError(res.error);
        setOtp('');
        toast.error('That code did not work', { description: res.error });
        return;
      }
      toast.success('Phone number updated');
      setStep('idle');
      setOtp('');
      router.refresh();
    });
  }

  return (
    <Card as="section" className="flex flex-col gap-4">
      <CardHeader>
        <div>
          <CardTitle>Change your number</CardTitle>
          <CardMeta>Currently {formatPhone(currentPhone)}</CardMeta>
        </div>
      </CardHeader>

      {step === 'idle' ? (
        <form onSubmit={submitPhone} className="flex flex-col gap-3" noValidate>
          <Field data-invalid={error ? true : undefined}>
            <Label htmlFor="new-phone">New phone number</Label>
            <Input
              id="new-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setError(null);
              }}
              disabled={pending}
              aria-invalid={error ? true : undefined}
              placeholder="+234 801 234 5678"
            />
            <FieldHint>We&apos;ll text a 6-digit code to confirm it&apos;s really you.</FieldHint>
            {error && <FieldError>{error}</FieldError>}
          </Field>
          <div className="flex justify-end">
            <Button
              type="submit"
              size="lg"
              disabled={pending || phone.replace(/\D/g, '').length < 10}
            >
              {pending ? 'Sending…' : 'Send code'}
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={submitCode} className="flex flex-col gap-3" noValidate>
          <Field data-invalid={error ? true : undefined}>
            <Label htmlFor="phone-otp">6-digit code</Label>
            <Input
              id="phone-otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otp}
              onChange={(e) => {
                setOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                setError(null);
              }}
              disabled={pending}
              aria-invalid={error ? true : undefined}
              placeholder="000000"
              className="text-center text-[20px] font-semibold tracking-[0.4em]"
            />
            <FieldHint>Sent to {formatPhone(phone)}.</FieldHint>
            {error && <FieldError>{error}</FieldError>}
          </Field>
          <div className="flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setStep('idle');
                setOtp('');
                setError(null);
              }}
            >
              Use a different number
            </Button>
            <Button type="submit" size="lg" disabled={pending || otp.length !== 6}>
              {pending ? 'Checking…' : 'Confirm'}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

export function SignOutButton() {
  const router = useRouter();
  return (
    <ConfirmDrawer
      trigger={
        <Button type="button" variant="destructive" size="lg" block>
          <LogOutIcon className="size-4" /> Sign out everywhere
        </Button>
      }
      icon={<LogOutIcon />}
      title="Sign out everywhere?"
      description="Every device signed in to your account — including this one — will need a new code to come back in."
      confirmLabel="Yes, sign out everywhere"
      cancelLabel="Stay signed in"
      successToast={false}
      onConfirm={async () => {
        const r = await signOutEverywhere();
        if (r.ok) {
          router.replace('/login' as Route);
          router.refresh();
        }
        return r;
      }}
    />
  );
}
