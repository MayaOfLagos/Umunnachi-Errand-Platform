'use client';

import * as React from 'react';
import { BanIcon, ShieldOffIcon, UserCogIcon, WalletIcon, WifiOffIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import {
  forceRunnerOffline,
  grantRunnerRole,
  revokeRunnerRole,
  setRunnerSuspended,
} from '../../_lib/actions';
import type { RunnerFleetRow } from '../_lib/queries';
import { AdjustEarningsDialog } from './adjust-earnings-dialog';

export interface RunnerHeaderActionsProps {
  runner: RunnerFleetRow;
}

export function RunnerHeaderActions({ runner }: RunnerHeaderActionsProps) {
  const [forcingOffline, setForcingOffline] = React.useState(false);
  const [suspending, setSuspending] = React.useState<boolean | null>(null);
  const [adjusting, setAdjusting] = React.useState(false);
  const [grantingRole, setGrantingRole] = React.useState(false);
  const [revokingRole, setRevokingRole] = React.useState(false);

  const userId = runner.user_id ?? '';
  const name = runner.name;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => setAdjusting(true)}>
          <WalletIcon />
          Adjust earnings
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">More actions</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              disabled={runner.status === 'offline' || runner.status === 'suspended'}
              onSelect={() => setForcingOffline(true)}
            >
              <WifiOffIcon />
              Force offline
            </DropdownMenuItem>
            <DropdownMenuItem
              variant={runner.is_suspended ? undefined : 'destructive'}
              onSelect={() => setSuspending(!runner.is_suspended)}
            >
              <BanIcon />
              {runner.is_suspended ? 'Reinstate' : 'Suspend'}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setGrantingRole(true)}>
              <UserCogIcon />
              Grant runner role
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setRevokingRole(true)}>
              <ShieldOffIcon />
              Revoke runner role
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <AdjustEarningsDialog
        open={adjusting}
        onOpenChange={setAdjusting}
        runnerId={userId}
        runnerName={name}
      />

      <ConfirmDialog
        open={forcingOffline}
        onOpenChange={setForcingOffline}
        variant="destructive"
        title={`Force ${name ?? 'this runner'} offline?`}
        description="Ends their online session immediately and expires any pending delivery offer. They can go online again from their own app whenever they like."
        confirmLabel="Force offline"
        onConfirm={() => forceRunnerOffline({ user_id: userId })}
        successToast={{ title: 'Runner forced offline', description: `${name} is now offline.` }}
      />

      <ConfirmDialog
        open={suspending !== null}
        onOpenChange={(open) => !open && setSuspending(null)}
        variant={suspending ? 'destructive' : 'default'}
        title={
          suspending ? `Suspend ${name ?? 'this runner'}?` : `Reinstate ${name ?? 'this runner'}?`
        }
        description={
          suspending
            ? 'They are taken offline immediately, any pending offer is expired, and they cannot go online again until reinstated.'
            : 'They can go online and receive delivery offers again right away.'
        }
        confirmLabel={suspending ? 'Suspend runner' : 'Reinstate runner'}
        requireReason={{
          label: suspending ? 'Reason for suspension' : 'Reason for reinstating',
          placeholder: suspending
            ? 'e.g. Three customer complaints this week'
            : 'e.g. Issue resolved',
        }}
        typedConfirmation={suspending ? 'SUSPEND' : undefined}
        onConfirm={(reason) =>
          suspending === null
            ? undefined
            : setRunnerSuspended({ user_id: userId, suspended: suspending, reason: reason ?? '' })
        }
        successToast={{
          title: suspending ? 'Runner suspended' : 'Runner reinstated',
          description: suspending
            ? `${name} is hidden from dispatch until reinstated.`
            : `${name} can go online again.`,
        }}
      />

      <ConfirmDialog
        open={grantingRole}
        onOpenChange={setGrantingRole}
        title={`Grant the runner role to ${name ?? 'this person'}?`}
        description="Lets them use the runner app and receive delivery offers. Safe to repeat — granting a role someone already has does nothing."
        confirmLabel="Grant runner role"
        onConfirm={() => grantRunnerRole({ user_id: userId })}
        successToast={{
          title: 'Runner role granted',
          description: `${name} can now use the runner app.`,
        }}
      />

      <ConfirmDialog
        open={revokingRole}
        onOpenChange={setRevokingRole}
        variant="destructive"
        title={`Revoke the runner role from ${name ?? 'this person'}?`}
        description="They immediately stop receiving delivery offers and can no longer use the runner app. Their trip history and profile stay on record."
        confirmLabel="Revoke runner role"
        onConfirm={() => revokeRunnerRole({ user_id: userId })}
        successToast={{
          title: 'Runner role revoked',
          description: `${name} no longer has runner access.`,
        }}
      />
    </>
  );
}
