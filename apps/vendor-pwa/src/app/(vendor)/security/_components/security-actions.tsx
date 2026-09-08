'use client';

import * as React from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { LogOutIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import { signOutEverywhere } from '@/app/(vendor)/security/_lib/actions';

export function SignOutEverywhereButton() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Button type="button" variant="destructive" onClick={() => setOpen(true)}>
        <LogOutIcon className="size-4" /> Sign out everywhere
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        variant="destructive"
        icon={<LogOutIcon />}
        title="Sign out everywhere?"
        description="Every device signed in to your stall — including this one — will need a new code to come back in."
        confirmLabel="Sign out everywhere"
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
    </>
  );
}
