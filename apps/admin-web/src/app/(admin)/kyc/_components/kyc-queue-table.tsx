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
import { EmptyState } from '@/components/admin/empty-state';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { kycStatusMeta, KYC_STATUS_META } from '@/components/vendor-admin/_lib/labels';
import type { KycQueueRow } from '../_lib/queries';

export function KycQueueTable({ rows }: { rows: KycQueueRow[] }) {
  const router = useRouter();
  const [status, setStatus] = React.useState('all');

  const filtered = status === 'all' ? rows : rows.filter((r) => r.status === status);

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={ShieldCheckIcon}
        title="No vendors yet"
        description="KYC submissions appear here once vendors have an onboarding flow to complete."
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-[220px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses ({rows.length})</SelectItem>
            {Object.keys(KYC_STATUS_META).map((key) => {
              const count = rows.filter((r) => r.status === key).length;
              return (
                <SelectItem key={key} value={key}>
                  {kycStatusMeta(key).label} ({count})
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
        <span className="text-muted-foreground text-xs">
          {filtered.length} of {rows.length} vendors
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ShieldCheckIcon}
          title="No vendors match"
          description="Try another status."
        />
      ) : (
        <div className="bg-card overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="bg-muted/40">Vendor</TableHead>
                <TableHead className="bg-muted/40">Owner</TableHead>
                <TableHead className="bg-muted/40">Status</TableHead>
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
                    key={row.vendor_id}
                    className="cursor-pointer"
                    tabIndex={0}
                    onClick={() => router.push(`/vendors/${row.vendor_id}?tab=kyc` as Route)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        router.push(`/vendors/${row.vendor_id}?tab=kyc` as Route);
                      }
                    }}
                  >
                    <TableCell className="font-medium">{row.vendor_name}</TableCell>
                    <TableCell>
                      <UserChip size="sm" name={row.owner_name} phone={row.owner_phone} />
                    </TableCell>
                    <TableCell>
                      <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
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
