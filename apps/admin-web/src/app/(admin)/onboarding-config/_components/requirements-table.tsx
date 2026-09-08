'use client';

import * as React from 'react';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ClipboardListIcon,
  PencilLineIcon,
  Trash2Icon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from '@/components/ui/toast';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { EmptyState } from '@/components/admin/empty-state';
import { StatusBadge } from '@/components/admin/status-badge';
import { KYC_FIELD_TYPE_LABELS } from '@/components/vendor-admin/_lib/labels';
import { deleteRequirement, setRequirementActive, setRequirementSortOrder } from '../_lib/actions';
import type { KycRequirementRow } from '../_lib/queries';
import { RequirementDialog } from './requirement-dialog';

export function RequirementsTable({
  rows: initialRows,
  answeredKeys,
}: {
  rows: KycRequirementRow[];
  answeredKeys: Set<string>;
}) {
  const [rows, setRows] = React.useState(initialRows);
  const [editing, setEditing] = React.useState<KycRequirementRow | null | undefined>(undefined);
  const [deleting, setDeleting] = React.useState<KycRequirementRow | null>(null);
  const [, startReorder] = React.useTransition();

  React.useEffect(() => setRows(initialRows), [initialRows]);

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    const a = next[index]!;
    const b = next[target]!;
    const swappedA = { ...a, sort_order: b.sort_order };
    const swappedB = { ...b, sort_order: a.sort_order };
    next[index] = swappedB;
    next[target] = swappedA;
    setRows(next);
    startReorder(async () => {
      const [ra, rb] = await Promise.all([
        setRequirementSortOrder({ key: a.key, sortOrder: b.sort_order }),
        setRequirementSortOrder({ key: b.key, sortOrder: a.sort_order }),
      ]);
      if (!ra.ok || !rb.ok) {
        setRows(initialRows);
        toast.add({
          title: "Couldn't reorder",
          description: !ra.ok ? ra.error : !rb.ok ? rb.error : undefined,
          type: 'error',
        });
      }
    });
  };

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={ClipboardListIcon}
        title="No requirements yet"
        description="Create the first step of the vendor onboarding wizard."
      />
    );
  }

  return (
    <>
      <div className="bg-card overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="bg-muted/40">Requirement</TableHead>
              <TableHead className="bg-muted/40">Type</TableHead>
              <TableHead className="bg-muted/40">Required</TableHead>
              <TableHead className="bg-muted/40">Active</TableHead>
              <TableHead className="bg-muted/40 text-right">Order</TableHead>
              <TableHead className="bg-muted/40 w-20" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => {
              const inUse = answeredKeys.has(row.key);
              return (
                <TableRow key={row.key}>
                  <TableCell>
                    <div className="min-w-0">
                      <div className="font-medium">{row.label}</div>
                      <div className="text-muted-foreground font-mono text-xs">{row.key}</div>
                      {row.help && (
                        <div className="text-muted-foreground truncate text-xs">{row.help}</div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {KYC_FIELD_TYPE_LABELS[row.type] ?? row.type}
                  </TableCell>
                  <TableCell>
                    {row.required ? (
                      <StatusBadge tone="outline">Required</StatusBadge>
                    ) : (
                      <span className="text-muted-foreground text-xs">Optional</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <RequirementActiveSwitch row={row} />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={index === 0}
                        aria-label={`Move ${row.label} up`}
                        onClick={() => move(index, -1)}
                      >
                        <ChevronUpIcon />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={index === rows.length - 1}
                        aria-label={`Move ${row.label} down`}
                        onClick={() => move(index, 1)}
                      >
                        <ChevronDownIcon />
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edit ${row.label}`}
                        onClick={() => setEditing(row)}
                      >
                        <PencilLineIcon />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={inUse}
                        aria-label={
                          inUse
                            ? `${row.label} has vendor answers — deactivate instead`
                            : `Delete ${row.label}`
                        }
                        title={
                          inUse ? 'Vendors have answered this — deactivate instead' : undefined
                        }
                        onClick={() => setDeleting(row)}
                      >
                        <Trash2Icon />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <RequirementDialog
        key={editing?.key ?? 'none'}
        requirement={editing}
        open={editing !== undefined}
        onOpenChange={(open) => !open && setEditing(undefined)}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        variant="destructive"
        title={deleting ? `Delete "${deleting.label}"?` : 'Delete requirement?'}
        description="Removed from the onboarding wizard immediately. This cannot be undone."
        confirmLabel="Delete requirement"
        onConfirm={() => deleteRequirement({ key: deleting?.key ?? '' })}
        successToast={{ title: 'Requirement deleted' }}
      />
    </>
  );
}

function RequirementActiveSwitch({ row }: { row: KycRequirementRow }) {
  const [pending, startTransition] = React.useTransition();
  const [checked, setChecked] = React.useState(row.is_active);

  React.useEffect(() => setChecked(row.is_active), [row.is_active]);

  const onCheckedChange = (next: boolean) => {
    setChecked(next);
    startTransition(async () => {
      const result = await setRequirementActive({ key: row.key, isActive: next });
      if (!result.ok) {
        setChecked(!next);
        toast.add({ title: "Couldn't update", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: next ? 'Requirement activated' : 'Requirement deactivated',
        description: row.label,
        type: 'success',
      });
    });
  };

  return (
    <Switch
      checked={checked}
      disabled={pending}
      onCheckedChange={onCheckedChange}
      aria-label={checked ? `Deactivate ${row.label}` : `Activate ${row.label}`}
    />
  );
}
