'use client';

import * as React from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { ShieldCheckIcon } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { EmptyState } from '@/components/admin/empty-state';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { kycStatusMeta, KYC_STATUS_META } from '@/components/vendor-admin/_lib/labels';
import { humanize } from '@/lib/status';
import type { KycQueueRow } from '../_lib/queries';

type SubjectFilter = 'all' | 'vendor' | 'runner';

/**
 * Two things a reviewer cannot otherwise see, both of them about the stall
 * rather than the paperwork (F3).
 *
 *   approved_hidden  the documents are approved and the stall is still
 *                    `pending_review`, so no customer can see it. Somebody has
 *                    to make it visible; `closed` counts as visible, because a
 *                    closed stall is browsable and its owner opens it herself.
 *   live_unverified  the stall is open to customers and was never verified.
 *                    This is the F1 case, and it is the filter that had rows in
 *                    it on the morning this was written.
 */
type AttentionFilter = 'all' | 'approved_hidden' | 'live_unverified';

const isApprovedHidden = (r: KycQueueRow) =>
  r.subject === 'vendor' && r.status === 'approved' && r.vendor_status === 'pending_review';

const isLiveUnverified = (r: KycQueueRow) =>
  r.subject === 'vendor' && r.vendor_status === 'open' && !r.is_verified;

function subjectHref(row: KycQueueRow): Route {
  return (
    row.subject === 'runner'
      ? `/runners/${row.subject_id}?tab=kyc`
      : `/vendors/${row.subject_id}?tab=kyc`
  ) as Route;
}

export function KycQueueTable({ rows }: { rows: KycQueueRow[] }) {
  const router = useRouter();
  const [subject, setSubject] = React.useState<SubjectFilter>('all');
  const [status, setStatus] = React.useState('all');
  const [attention, setAttention] = React.useState<AttentionFilter>('all');

  const bySubject = subject === 'all' ? rows : rows.filter((r) => r.subject === subject);
  const byStatus = status === 'all' ? bySubject : bySubject.filter((r) => r.status === status);
  const filtered =
    attention === 'all'
      ? byStatus
      : byStatus.filter(attention === 'approved_hidden' ? isApprovedHidden : isLiveUnverified);

  const vendorCount = rows.filter((r) => r.subject === 'vendor').length;
  const runnerCount = rows.filter((r) => r.subject === 'runner').length;
  const approvedHiddenCount = rows.filter(isApprovedHidden).length;
  const liveUnverifiedCount = rows.filter(isLiveUnverified).length;

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={ShieldCheckIcon}
        title="Nothing to review yet"
        description="KYC submissions appear here once vendors and runners have an onboarding flow to complete."
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          value={subject}
          onValueChange={(v) => v && setSubject(v as SubjectFilter)}
        >
          <ToggleGroupItem value="all">All ({rows.length})</ToggleGroupItem>
          <ToggleGroupItem value="vendor">Vendors ({vendorCount})</ToggleGroupItem>
          <ToggleGroupItem value="runner">Runners ({runnerCount})</ToggleGroupItem>
        </ToggleGroup>

        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-[220px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses ({bySubject.length})</SelectItem>
            {Object.keys(KYC_STATUS_META).map((key) => {
              const count = bySubject.filter((r) => r.status === key).length;
              return (
                <SelectItem key={key} value={key}>
                  {kycStatusMeta(key).label} ({count})
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>

        <ToggleGroup
          type="single"
          variant="outline"
          // The labels are long; at 360px they wrap instead of pushing the page sideways.
          className="flex-wrap"
          value={attention}
          onValueChange={(v) => v && setAttention(v as AttentionFilter)}
        >
          <ToggleGroupItem value="all">Any stall</ToggleGroupItem>
          <ToggleGroupItem value="approved_hidden">
            Approved but not live ({approvedHiddenCount})
          </ToggleGroupItem>
          <ToggleGroupItem value="live_unverified">
            Live but not verified ({liveUnverifiedCount})
          </ToggleGroupItem>
        </ToggleGroup>

        <span className="text-muted-foreground ml-auto text-xs">
          {filtered.length} of {rows.length}
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ShieldCheckIcon}
          title="No submissions match"
          description="Try another filter."
        />
      ) : (
        <div className="bg-card overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="bg-muted/40">Kind</TableHead>
                <TableHead className="bg-muted/40">Name</TableHead>
                <TableHead className="bg-muted/40">Person</TableHead>
                <TableHead className="bg-muted/40">Status</TableHead>
                <TableHead className="bg-muted/40">Stall</TableHead>
                <TableHead className="bg-muted/40 text-right">Answered</TableHead>
                <TableHead className="bg-muted/40">Submitted</TableHead>
                <TableHead className="bg-muted/40">Waiting</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => {
                const meta = kycStatusMeta(row.status);
                return (
                  <TableRow
                    key={`${row.subject}:${row.subject_id}`}
                    className="cursor-pointer"
                    tabIndex={0}
                    onClick={() => router.push(subjectHref(row))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') router.push(subjectHref(row));
                    }}
                  >
                    <TableCell>
                      <StatusBadge tone={row.subject === 'runner' ? 'secondary' : 'outline'}>
                        {row.subject === 'runner' ? 'Runner' : 'Vendor'}
                      </StatusBadge>
                    </TableCell>
                    <TableCell className="font-medium">
                      {row.subject_name}
                      {row.subject_detail && (
                        <span className="text-muted-foreground ml-1.5 text-xs font-normal">
                          {humanize(row.subject_detail)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <UserChip size="sm" name={row.person_name} phone={row.person_phone} />
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                    </TableCell>
                    <TableCell>
                      {row.vendor_status ? (
                        <StatusBadge kind="vendor" value={row.vendor_status} />
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {row.answered_required_count ?? 0}/{row.required_count ?? 0}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      <RelativeTime value={row.submitted_at} />
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {row.status === 'submitted' && row.waiting_hours != null
                        ? `${row.waiting_hours}h`
                        : '—'}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
