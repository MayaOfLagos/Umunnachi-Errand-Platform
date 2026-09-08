'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Card, CardHeader, CardMeta, CardTitle } from '@/components/ahia/surface';
import { toast } from '@/components/ahia/toast';
import { initials } from '@/lib/format';
import { updateContactEmail, updateDisplayName } from '@/app/(vendor)/profile/_lib/actions';

const CONTROL = 'h-11 rounded-control bg-surface px-3.5 text-base md:h-10 md:text-sm';

export function ProfileForm({
  initialName,
  initialEmail,
}: {
  initialName: string;
  initialEmail: string;
}) {
  const router = useRouter();
  const [name, setName] = React.useState(initialName);
  const [email, setEmail] = React.useState(initialEmail);
  const [savingName, setSavingName] = React.useState(false);
  const [savingEmail, setSavingEmail] = React.useState(false);

  const onSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingName(true);
    const res = await updateDisplayName({ displayName: name });
    setSavingName(false);
    if (!res.ok) {
      toast.error('Could not save your name', { description: res.error });
      return;
    }
    toast.success('Name updated');
    router.refresh();
  };

  const onSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (email === initialEmail) {
      toast.info('Nothing changed');
      return;
    }
    setSavingEmail(true);
    const res = await updateContactEmail({ email });
    setSavingEmail(false);
    if (!res.ok) {
      toast.error('Could not update your email', { description: res.error });
      return;
    }
    toast.success('Check your inbox', {
      description: `We sent a confirmation link to ${email} — it only takes effect once you click it.`,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <Card as="section" className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
        <span className="bg-accent text-on-accent grid size-16 shrink-0 place-items-center rounded-full text-[20px] font-bold">
          {initials(name)}
        </span>
        <div className="min-w-0">
          <p className="text-[16px] font-semibold">{name || 'Vendor'}</p>
          <p className="text-text-muted text-[13px]">Owner of your stall on Errand</p>
        </div>
      </Card>

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Owner display name</CardTitle>
            <CardMeta>Shown to Errand support and on your activity log</CardMeta>
          </div>
        </CardHeader>
        <form onSubmit={onSaveName} className="flex flex-col gap-3" noValidate>
          <Field>
            <FieldLabel htmlFor="profile-name" className="text-[13.5px] font-medium">
              Full name
            </FieldLabel>
            <Input
              id="profile-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={CONTROL}
              required
              minLength={2}
            />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" disabled={savingName || name.trim().length < 2}>
              {savingName ? 'Saving…' : 'Save name'}
            </Button>
          </div>
        </form>
      </Card>

      <Card as="section" className="flex flex-col gap-4">
        <CardHeader>
          <div>
            <CardTitle>Contact email</CardTitle>
            <CardMeta>For receipts and account notices — not used to sign in</CardMeta>
          </div>
        </CardHeader>
        <form onSubmit={onSaveEmail} className="flex flex-col gap-3" noValidate>
          <Field>
            <FieldLabel htmlFor="profile-email" className="text-[13.5px] font-medium">
              Email address
            </FieldLabel>
            <Input
              id="profile-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={CONTROL}
            />
            <FieldDescription className="text-[12.5px]">
              We&apos;ll send a confirmation link to the new address before it takes effect.
            </FieldDescription>
          </Field>
          <div className="flex justify-end">
            <Button type="submit" disabled={savingEmail}>
              {savingEmail ? 'Sending…' : 'Save email'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
