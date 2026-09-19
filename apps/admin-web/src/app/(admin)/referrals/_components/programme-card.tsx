'use client';

/**
 * The referral programme, set up where the referrals are.
 *
 * Owner decision 2 (2026-09-18): every knob the programme depends on is edited
 * by the admin, in one place, with plain labels. That place is these rows — the
 * same `referral.*` settings Settings → Referrals lists, rendered by the same
 * row component and saved through the same dialog and the same RPC. There is no
 * second copy of any label, any bound or any consequence: an operator standing
 * on this page sees exactly what they would see on the settings page, and a
 * change made here is on both screens before they look.
 *
 * The switch at the top is the one knob worth answering before you scroll: while
 * `referral.enabled` is off the customer app hides the share card and the code
 * entry, and a code cannot be applied at all.
 */

import * as React from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { ArrowRightIcon, GiftIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ItemGroup } from '@/components/ui/item';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ErrorState } from '@/components/admin/error-state';
import { StatusBadge } from '@/components/admin/status-badge';
import { SettingEditorDialog } from '@/components/settings/setting-editor-dialog';
import { SettingRowItem } from '@/components/settings/setting-row';
import type { SettingRow } from '@/components/settings/types';

export interface ProgrammeCardProps {
  rows: SettingRow[];
  error: string | null;
}

export function ProgrammeCard({ rows, error }: ProgrammeCardProps) {
  const [editing, setEditing] = React.useState<SettingRow | null>(null);
  const [open, setOpen] = React.useState(false);

  const enabledRow = rows.find((r) => r.key === 'referral.enabled') ?? null;
  const on = enabledRow?.value === true;

  if (error) {
    return (
      <ErrorState
        variant="inline"
        title="Couldn't load the referral programme"
        message={`${error} — the referrals below are unaffected.`}
      />
    );
  }
  if (rows.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <GiftIcon className="text-muted-foreground size-4 shrink-0" />
          The programme
          <StatusBadge tone={on ? 'success' : 'secondary'}>{on ? 'Running' : 'Off'}</StatusBadge>
        </CardTitle>
        <CardDescription>
          {on
            ? 'Customers can share their code, and a code applied now pays both sides when the invited friend’s first qualifying order is delivered.'
            : 'The customer app hides the share card and the code entry, and no new code can be applied. A referral applied while the programme was on is still honoured and still pays.'}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link href={'/settings?tab=referrals' as Route}>
              Settings
              <ArrowRightIcon />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <Collapsible open={open} onOpenChange={setOpen} className="flex flex-col gap-3">
          <ItemGroup className="gap-2">
            {/* The switch is always in view; the rest of the programme opens
                below it, because nine rows above a table is a page nobody
                scrolls past. */}
            {enabledRow && <SettingRowItem row={enabledRow} onEdit={setEditing} />}
          </ItemGroup>
          <CollapsibleTrigger asChild>
            <Button variant="outline" size="sm" className="self-start">
              {open ? 'Hide the rest' : `Set up the programme (${rows.length - 1} more)`}
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ItemGroup className="gap-2">
              {rows
                .filter((r) => r.key !== 'referral.enabled')
                .map((row) => (
                  <SettingRowItem key={row.key} row={row} onEdit={setEditing} />
                ))}
            </ItemGroup>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>

      {/* Villages are only needed by the surge editor, which no referral key uses. */}
      <SettingEditorDialog row={editing} villages={[]} onClose={() => setEditing(null)} />
    </Card>
  );
}
