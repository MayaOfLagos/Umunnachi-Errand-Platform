'use client';

import * as React from 'react';
import { ShieldAlertIcon, UserPlusIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/admin/responsive-dialog';
import { UserChip } from '@/components/admin/user-chip';
import { UserCombobox, type UserOption } from '@/components/people/user-combobox';
import { statusOptions } from '@/lib/status';
import { grantRole } from '../_lib/actions';
import { APP_ROLE_VALUES } from '../_lib/schemas';

const ROLE_OPTIONS = statusOptions('role', APP_ROLE_VALUES);

export interface GrantRoleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userOptions: UserOption[];
  /** Preselected user, from a row's "Grant another role" action — locks the picker. */
  fixedUser?: UserOption | null;
}

/**
 * Header action and per-row "Grant…" both open this dialog. `admin_grant_role` is
 * idempotent, so re-granting a role someone already has is a harmless no-op the
 * RPC absorbs quietly.
 */
export function GrantRoleDialog({
  open,
  onOpenChange,
  userOptions,
  fixedUser,
}: GrantRoleDialogProps) {
  const fieldId = React.useId();
  const [user, setUser] = React.useState<UserOption | null>(fixedUser ?? null);
  const [role, setRole] = React.useState<(typeof APP_ROLE_VALUES)[number]>('customer');
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (open) {
      setUser(fixedUser ?? null);
      setRole('customer');
      setError(null);
    }
  }, [open, fixedUser]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || isPending) return;
    setError(null);
    startTransition(async () => {
      const result = await grantRole({ user_id: user.value, role });
      if (!result.ok) {
        setError(result.error);
        toast.add({ title: 'Role not granted', description: result.error, type: 'error' });
        return;
      }
      const roleLabel = ROLE_OPTIONS.find((o) => o.value === role)?.label ?? role;
      toast.add({
        title: `${roleLabel} role granted`,
        description: `${user.name ?? 'This person'} can now use ${roleLabel.toLowerCase()} features.`,
        type: 'success',
      });
      onOpenChange(false);
    });
  };

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="contents">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Grant a role</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              Roles stack — granting one does not remove another the person already has.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>

          <ResponsiveDialogBody>
            <Field>
              <FieldLabel htmlFor={`${fieldId}-user`}>Person</FieldLabel>
              {fixedUser ? (
                <div className="bg-muted/40 rounded-lg border p-2">
                  <UserChip name={fixedUser.name} phone={fixedUser.phone} email={fixedUser.email} />
                </div>
              ) : (
                <UserCombobox
                  id={`${fieldId}-user`}
                  items={userOptions}
                  value={user}
                  onChange={setUser}
                  disabled={isPending}
                />
              )}
            </Field>

            <Field>
              <FieldLabel htmlFor={`${fieldId}-role`}>Role</FieldLabel>
              <NativeSelect
                id={`${fieldId}-role`}
                value={role}
                disabled={isPending}
                onChange={(e) => setRole(e.target.value as (typeof APP_ROLE_VALUES)[number])}
              >
                {ROLE_OPTIONS.map((o) => (
                  <NativeSelectOption key={o.value} value={o.value}>
                    {o.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>

            {role === 'admin' && (
              <Alert variant="destructive">
                <ShieldAlertIcon />
                <AlertTitle>Admins can change money and settings</AlertTitle>
                <AlertDescription>
                  This grants full access to this console — payouts, refunds, wallet adjustments and
                  system settings included. Only grant it to people you trust with all of that.
                </AlertDescription>
              </Alert>
            )}

            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
          </ResponsiveDialogBody>

          <ResponsiveDialogFooter>
            <ResponsiveDialogClose asChild>
              <Button type="button" variant="outline" disabled={isPending}>
                Cancel
              </Button>
            </ResponsiveDialogClose>
            <Button type="submit" disabled={isPending || !user}>
              {isPending && <Spinner />}
              <UserPlusIcon />
              Grant role
            </Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
