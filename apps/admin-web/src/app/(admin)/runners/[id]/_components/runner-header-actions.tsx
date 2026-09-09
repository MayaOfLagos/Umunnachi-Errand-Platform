'use client';

import * as React from 'react';
import { BanIcon, ChevronDownIcon, WifiOffIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { forceRunnerOffline, setRunnerStatus } from '../../_lib/actions';
import type { RunnerDirectoryRow } from '../../_lib/queries';

export function RunnerHeaderActions({ runner }: { runner: RunnerDirectoryRow }) {
  const [forcingOffline, setForcingOffline] = React.useState(false);
  const [statusOpen, setStatusOpen] = React.useState(false);
  const name = runner.name ?? 'this runner';
  const nextSuspended = !runner.is_suspended;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline">
            Actions
            <ChevronDownIcon />
          </Button>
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
            onSelect={() => setStatusOpen(true)}
          >
            <BanIcon />
            {runner.is_suspended ? 'Reinstate' : 'Suspend'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={forcingOffline}
        onOpenChange={setForcingOffline}
        variant="destructive"
        title={`Force ${name} offline?`}
        description="Ends their online session immediately and expires any pending delivery offer. They can go online again from their own app whenever they like."
        confirmLabel="Force offline"
        onConfirm={() => forceRunnerOffline({ runner_id: runner.user_id ?? '' })}
        successToast={{ title: 'Runner forced offline', description: `${name} is now offline.` }}
      />

      <ConfirmDialog
        open={statusOpen}
        onOpenChange={setStatusOpen}
        variant={nextSuspended ? 'destructive' : 'default'}
        title={nextSuspended ? `Suspend ${name}?` : `Reinstate ${name}?`}
        description={
          nextSuspended
            ? 'They are taken offline immediately, any pending offer is expired, and they cannot go online again until reinstated. A live delivery is not reassigned automatically — check /orders if they are mid-delivery.'
            : 'They can go online and receive delivery offers again right away.'
        }
        confirmLabel={nextSuspended ? 'Suspend runner' : 'Reinstate runner'}
        requireReason={
          nextSuspended
            ? { label: 'Reason for suspension', minLength: 3 }
            : { label: 'Note (optional)', minLength: 0 }
        }
        typedConfirmation={nextSuspended ? 'SUSPEND' : undefined}
        onConfirm={(reason) =>
          setRunnerStatus({
            runner_id: runner.user_id ?? '',
            status: nextSuspended ? 'suspended' : 'active',
            note: reason || undefined,
          })
        }
        successToast={(data) => {
          const result = data as { had_active_order?: string | null } | undefined;
          return {
            title: nextSuspended ? 'Runner suspended' : 'Runner reinstated',
            description: nextSuspended
              ? result?.had_active_order
                ? `${name} is hidden from dispatch until reinstated. They are still carrying #${result.had_active_order} — reassign it on Orders.`
                : `${name} is hidden from dispatch until reinstated.`
              : `${name} can go online again.`,
          };
        }}
      />
    </>
  );
}
