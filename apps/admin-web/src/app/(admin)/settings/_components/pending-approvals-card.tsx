'use client';

/**
 * Dual approval, both halves of it.
 *
 * The card at the top of /settings lists every open proposal with its current →
 * proposed diff and who asked for it. A second admin approves or rejects.
 * Approve is disabled for the admin who proposed the change, with the reason
 * spelled out — `admin_approve_setting` raises `self_approval` for the same
 * case, so the rule holds whether or not the UI is the one enforcing it.
 */

import * as React from 'react';
import { ArrowRightIcon, CheckIcon, ShieldCheckIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { metaFor } from '@/components/settings/key-meta';
import { SettingValue } from '@/components/settings/setting-value';
import { approveSetting, rejectSetting } from '../_lib/actions';
import type { PendingRow } from '../_lib/queries';

export interface PendingApprovalsCardProps {
  open: PendingRow[];
  resolved: PendingRow[];
  /** The signed-in admin, so we can grey out self-approval. */
  currentUserId: string | null;
}

export function PendingApprovalsCard({
  open,
  resolved,
  currentUserId,
}: PendingApprovalsCardProps) {
  const [approving, setApproving] = React.useState<PendingRow | null>(null);
  const [rejecting, setRejecting] = React.useState<PendingRow | null>(null);

  if (open.length === 0 && resolved.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheckIcon className="size-4" />
          {open.length > 0
            ? `${open.length} ${open.length === 1 ? 'change waits' : 'changes wait'} for a second admin`
            : 'Dual approval'}
        </CardTitle>
        <CardDescription>
          {open.length > 0
            ? 'High-impact keys take two admins. Nothing below is live yet.'
            : 'Nothing is waiting. Recent decisions are listed below.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {open.map((row) => (
          <OpenProposal
            key={row.id ?? row.key}
            row={row}
            isOwnProposal={Boolean(currentUserId) && row.proposed_by === currentUserId}
            onApprove={() => setApproving(row)}
            onReject={() => setRejecting(row)}
          />
        ))}

        {resolved.length > 0 && (
          <div className="mt-1 flex flex-col gap-1.5">
            <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Recently decided
            </p>
            {resolved.map((row) => (
              <ResolvedProposal key={row.id ?? `${row.key}-${row.resolved_at}`} row={row} />
            ))}
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={approving !== null}
        onOpenChange={(o) => !o && setApproving(null)}
        icon={<CheckIcon />}
        title={approving ? `Apply ${metaFor(approving.key ?? '').label}?` : 'Apply this change?'}
        description={
          approving
            ? `The new value goes live the moment you approve, and ${approving.proposed_by_name ?? 'the proposer'} is recorded alongside you in the audit log.`
            : undefined
        }
        confirmLabel="Approve and apply"
        onConfirm={() =>
          approving?.id ? approveSetting({ pendingId: approving.id }) : Promise.resolve()
        }
        successToast={{
          title: 'Change approved',
          description: 'The new value is live and the history records both admins.',
        }}
      >
        {approving && <ProposalDiff row={approving} />}
      </ConfirmDialog>

      <ConfirmDialog
        open={rejecting !== null}
        onOpenChange={(o) => !o && setRejecting(null)}
        variant="destructive"
        title={rejecting ? `Reject ${metaFor(rejecting.key ?? '').label}?` : 'Reject this change?'}
        description="The setting keeps its current value. Your note goes to the audit log so the proposer can see why."
        confirmLabel="Reject change"
        requireReason={{
          label: 'Why are you rejecting it?',
          placeholder: 'e.g. Commission changes are frozen until the vendor meeting on Friday.',
        }}
        onConfirm={(reason) =>
          rejecting?.id
            ? rejectSetting({ pendingId: rejecting.id, note: reason ?? '' })
            : Promise.resolve()
        }
        successToast={{
          title: 'Change rejected',
          description: 'The setting is unchanged and the proposer can see your note.',
        }}
      >
        {rejecting && <ProposalDiff row={rejecting} />}
      </ConfirmDialog>
    </Card>
  );
}

function ProposalDiff({ row }: { row: PendingRow }) {
  const meta = metaFor(row.key ?? '');
  return (
    <div className="bg-muted/40 flex flex-col gap-2 rounded-lg border p-3 text-sm">
      <code className="text-muted-foreground font-mono text-xs">{row.key}</code>
      <div className="flex flex-wrap items-center gap-2">
        <SettingValue value={row.current_value} type={meta.type} muted />
        <ArrowRightIcon className="text-muted-foreground size-3.5" aria-hidden />
        <SettingValue value={row.proposed_value} type={meta.type} />
      </div>
      {row.note && <p className="text-muted-foreground text-xs italic">“{row.note}”</p>}
    </div>
  );
}

function OpenProposal({
  row,
  isOwnProposal,
  onApprove,
  onReject,
}: {
  row: PendingRow;
  isOwnProposal: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  const meta = metaFor(row.key ?? '');
  const approveButton = (
    <Button size="sm" onClick={onApprove} disabled={isOwnProposal}>
      <CheckIcon />
      Approve
    </Button>
  );

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
          {meta.label}
          <code className="text-muted-foreground font-mono text-[11px] font-normal">{row.key}</code>
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
          <SettingValue value={row.current_value} type={meta.type} muted />
          <ArrowRightIcon className="text-muted-foreground size-3.5" aria-hidden />
          <SettingValue value={row.proposed_value} type={meta.type} />
        </div>
        <p className="text-muted-foreground mt-1 text-xs">
          Proposed by {row.proposed_by_name ?? 'an admin'} <RelativeTime value={row.proposed_at} />
          {isOwnProposal && ' — that is you'}
        </p>
        {row.note && <p className="text-muted-foreground mt-1 text-xs italic">“{row.note}”</p>}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {isOwnProposal ? (
          <Tooltip>
            <TooltipTrigger asChild>
              {/* A disabled button swallows pointer events, so the tooltip needs its own target. */}
              <span tabIndex={0}>{approveButton}</span>
            </TooltipTrigger>
            <TooltipContent>
              You proposed this change, so another admin has to approve it.
            </TooltipContent>
          </Tooltip>
        ) : (
          approveButton
        )}
        <Button variant="outline" size="sm" onClick={onReject}>
          <XIcon />
          {isOwnProposal ? 'Withdraw' : 'Reject'}
        </Button>
      </div>
    </div>
  );
}

function ResolvedProposal({ row }: { row: PendingRow }) {
  const meta = metaFor(row.key ?? '');
  const approved = row.status === 'approved';
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <StatusBadge tone={approved ? 'success' : 'secondary'}>
        {approved ? 'Approved' : 'Rejected'}
      </StatusBadge>
      <span className="font-medium">{meta.label}</span>
      <SettingValue value={row.proposed_value} type={meta.type} muted />
      <span className="text-muted-foreground">
        by {row.resolved_by_name ?? 'an admin'} <RelativeTime value={row.resolved_at} />
      </span>
      {row.resolution_note && (
        <span className="text-muted-foreground italic">“{row.resolution_note}”</span>
      )}
    </div>
  );
}
