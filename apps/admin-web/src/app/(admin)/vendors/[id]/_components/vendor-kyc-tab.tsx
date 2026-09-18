'use client';

import * as React from 'react';
import { CheckIcon, FileTextIcon, PaperclipIcon, RotateCcwIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { EmptyState } from '@/components/admin/empty-state';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { toast } from '@/components/ui/toast';
import { kycStatusMeta } from '@/components/vendor-admin/_lib/labels';
import { getKycFileUrl, reviewVendorKyc } from '../_lib/actions';
import type { VendorKycAnswerRow, VendorKycQueueRow } from '../_lib/queries';

export interface VendorKycTabProps {
  vendorId: string;
  vendorName: string;
  /** The stall's own status. Approval only moves a `pending_review` stall. */
  vendorStatus: string | null;
  summary: VendorKycQueueRow | null;
  answers: VendorKycAnswerRow[];
}

type FileValue = { name?: string; size?: number; mime?: string };

function answerText(row: VendorKycAnswerRow): React.ReactNode {
  if (!row.is_answered) return <span className="text-muted-foreground">Not answered</span>;
  if (row.type === 'file') {
    const v = row.value as FileValue | null;
    return v?.name ?? row.file_path?.split('/').pop() ?? 'Uploaded';
  }
  if (row.type === 'checkbox') {
    return row.value === true ? 'Yes' : row.value === false ? 'No' : '—';
  }
  if (row.type === 'select') {
    const options = (row.options as { value: string; label: string }[] | null) ?? [];
    const match = options.find((o) => o.value === row.value);
    return match?.label ?? String(row.value ?? '—');
  }
  if (row.value == null) return '—';
  return typeof row.value === 'string' ? row.value : JSON.stringify(row.value);
}

export function VendorKycTab({
  vendorId,
  vendorName,
  vendorStatus,
  summary,
  answers,
}: VendorKycTabProps) {
  const [decision, setDecision] = React.useState<
    'approved' | 'changes_requested' | 'rejected' | null
  >(null);
  // Only a hidden stall is moved by approval, so the checkbox only means
  // anything there. It resets every time the dialog opens.
  const hidden = vendorStatus === 'pending_review';
  const [keepHidden, setKeepHidden] = React.useState(false);
  const status = kycStatusMeta(summary?.status);
  const canReview = summary
    ? !['not_started', 'in_progress'].includes(summary.status ?? '')
    : false;

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium">Verification status</h3>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!canReview}
              title={!canReview ? "Vendor hasn't submitted for review yet" : undefined}
              onClick={() => setDecision('approved')}
            >
              <CheckIcon /> Approve
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canReview}
              title={!canReview ? "Vendor hasn't submitted for review yet" : undefined}
              onClick={() => setDecision('changes_requested')}
            >
              <RotateCcwIcon /> Request changes
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!canReview}
              title={!canReview ? "Vendor hasn't submitted for review yet" : undefined}
              onClick={() => setDecision('rejected')}
            >
              <XIcon /> Reject
            </Button>
          </div>
        </div>

        <DetailList columns={3}>
          <DetailItem label="Status">
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
          </DetailItem>
          <DetailItem label="Submitted">
            <RelativeTime value={summary?.submitted_at} />
            {summary?.waiting_hours != null && (
              <span className="text-muted-foreground"> · waiting {summary.waiting_hours}h</span>
            )}
          </DetailItem>
          <DetailItem label="Answered">
            {summary?.answered_required_count ?? 0}/{summary?.required_count ?? 0} required ·{' '}
            {summary?.answered_count ?? 0}/{summary?.requirements_count ?? 0} total
          </DetailItem>
          {summary?.reviewed_at && (
            <DetailItem label="Last reviewed">
              {summary.reviewer_name ?? 'An admin'} · <RelativeTime value={summary.reviewed_at} />
            </DetailItem>
          )}
          {summary?.review_note && (
            <DetailItem label="Review note" span>
              {summary.review_note}
            </DetailItem>
          )}
        </DetailList>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">Requirements</h3>
        {answers.length === 0 ? (
          <EmptyState
            icon={FileTextIcon}
            title="No requirements configured"
            description="Add requirements in Onboarding config."
          />
        ) : (
          <div className="bg-card overflow-hidden rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="bg-muted/40">Requirement</TableHead>
                  <TableHead className="bg-muted/40">Type</TableHead>
                  <TableHead className="bg-muted/40">Answer</TableHead>
                  <TableHead className="bg-muted/40">Updated</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {answers.map((row) => (
                  <TableRow key={row.requirement_key}>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium">{row.label}</span>
                        {row.required && (
                          <StatusBadge tone="outline" className="font-normal">
                            Required
                          </StatusBadge>
                        )}
                      </div>
                      {row.help && <div className="text-muted-foreground text-xs">{row.help}</div>}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">{row.type}</TableCell>
                    <TableCell className="text-sm">
                      {row.type === 'file' && row.is_answered && row.file_path ? (
                        <KycFileLink
                          vendorId={vendorId}
                          path={row.file_path}
                          label={answerText(row)}
                        />
                      ) : (
                        answerText(row)
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      <RelativeTime value={row.answered_at} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={decision === 'approved'}
        onOpenChange={(o) => {
          if (!o) setDecision(null);
          else setKeepHidden(false);
        }}
        title={`Approve ${vendorName}'s verification?`}
        description={
          hidden
            ? 'Unlocks onboarding-gated features, marks the vendor verified, and puts the stall in front of customers as closed. The owner opens it herself.'
            : 'Unlocks onboarding-gated features and marks the vendor verified. The stall stays exactly where it is.'
        }
        confirmLabel="Approve"
        requireReason={{ label: 'Note (optional)', minLength: 0 }}
        onConfirm={(note) =>
          reviewVendorKyc({
            vendorId,
            decision: 'approved',
            note,
            keepHidden: hidden && keepHidden,
          })
        }
        successToast={{
          title: 'KYC approved',
          description: hidden && !keepHidden ? `${vendorName} is now visible, closed` : vendorName,
        }}
      >
        {hidden && (
          <Field orientation="horizontal">
            <Checkbox
              id="kyc-keep-hidden"
              checked={keepHidden}
              onCheckedChange={(v) => setKeepHidden(v === true)}
            />
            <FieldContent>
              <FieldLabel htmlFor="kyc-keep-hidden">
                Approve without making the stall visible
              </FieldLabel>
              <FieldDescription>
                The stall stays in review and no customer sees it. To make it visible later, use
                Make visible in the vendor&apos;s More menu.
              </FieldDescription>
            </FieldContent>
          </Field>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={decision === 'changes_requested'}
        onOpenChange={(o) => !o && setDecision(null)}
        title={`Request changes from ${vendorName}?`}
        description="Reopens their KYC answers for editing until they resubmit."
        confirmLabel="Request changes"
        requireReason={{ label: 'What needs to change', minLength: 3 }}
        onConfirm={(note) => reviewVendorKyc({ vendorId, decision: 'changes_requested', note })}
        successToast={{ title: 'Changes requested', description: vendorName }}
      />

      <ConfirmDialog
        open={decision === 'rejected'}
        onOpenChange={(o) => !o && setDecision(null)}
        variant="destructive"
        title={`Reject ${vendorName}'s verification?`}
        description="The vendor stays unverified and can edit and resubmit."
        confirmLabel="Reject"
        requireReason={{ label: 'Reason', minLength: 3 }}
        onConfirm={(note) => reviewVendorKyc({ vendorId, decision: 'rejected', note })}
        successToast={{ title: 'KYC rejected', description: vendorName }}
      />
    </div>
  );
}

function KycFileLink({
  vendorId,
  path,
  label,
}: {
  vendorId: string;
  path: string;
  label: React.ReactNode;
}) {
  const [pending, setPending] = React.useState(false);

  const open = async () => {
    // Open the tab synchronously, inside the click's user-gesture, then point it at the
    // signed URL once the server action resolves — opening a tab *after* an `await` is
    // blocked as a popup by most browsers. Passing `noopener` here would make `window.open`
    // return null, so it's applied after navigating instead.
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    setPending(true);
    const result = await getKycFileUrl({ vendorId, path });
    setPending(false);
    if (!result.ok) {
      tab?.close();
      toast.add({ title: "Couldn't open file", description: result.error, type: 'error' });
      return;
    }
    if (tab) tab.location.href = result.data;
    else window.open(result.data, '_blank', 'noopener,noreferrer');
  };

  return (
    <Button variant="link" size="sm" className="h-auto p-0" disabled={pending} onClick={open}>
      <PaperclipIcon className="size-3.5" />
      {label}
    </Button>
  );
}
