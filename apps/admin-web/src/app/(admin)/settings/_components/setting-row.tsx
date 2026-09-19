'use client';

/**
 * One row on the settings list: what the key is, what it holds today, who
 * touched it last, and the way in to change it.
 *
 * `features.*` keys are shown here but never edited here — the source of truth
 * is still `admin_settings`, but the only write path for a flag is
 * /feature-flags, so the two layers cannot drift.
 */

import Link from 'next/link';
import type { Route } from 'next';
import { ArrowRightIcon, EyeIcon, LockIcon, PencilIcon, ShieldCheckIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { isReadOnlyKey, metaFor } from '@/components/settings/key-meta';
import { SettingValue } from '@/components/settings/setting-value';
import type { SettingRow } from '../_lib/queries';

export interface SettingRowItemProps {
  row: SettingRow;
  onEdit: (row: SettingRow) => void;
}

export function SettingRowItem({ row, onEdit }: SettingRowItemProps) {
  const meta = metaFor(row.key);
  const pending = Boolean(row.pending_id);
  const readOnly = meta.readOnlyHere === true;
  // The three feature universes: shown in full, never writable by anyone
  // (`admin__read_only_setting`). Not a credential, and no longer called one.
  const locked = isReadOnlyKey(row.key);

  return (
    <Item
      // The anchor /feature-flags links to (`/settings?tab=features#features.x`);
      // scroll-mt clears the sticky header.
      id={row.key}
      variant="outline"
      className="scroll-mt-20 flex-col items-stretch gap-3 sm:flex-row sm:items-start sm:gap-4"
    >
      <ItemContent className="min-w-0 sm:flex-[2]">
        <ItemTitle className="flex flex-wrap items-center gap-1.5">
          {meta.label}
          {row.requires_dual_approval && (
            <Badge variant="outline" className="gap-1 font-normal">
              <ShieldCheckIcon className="size-3" />
              Two admins
            </Badge>
          )}
          {row.is_public && (
            <Badge variant="secondary" className="font-normal">
              Public
            </Badge>
          )}
          {locked && (
            <Badge variant="outline" className="gap-1 font-normal">
              <LockIcon className="size-3" />
              Read-only
            </Badge>
          )}
          {pending && (
            <StatusBadge tone="warning" className="font-normal">
              Awaiting approval
            </StatusBadge>
          )}
        </ItemTitle>
        <ItemDescription className="text-pretty">
          {meta.help ?? row.description ?? 'No description recorded for this key.'}
          {locked && meta.readOnlyReason && (
            <span className="text-muted-foreground mt-1 block">{meta.readOnlyReason}</span>
          )}
        </ItemDescription>
        <code className="text-muted-foreground mt-0.5 block truncate font-mono text-[11px]">
          {row.key}
        </code>
      </ItemContent>

      <div className="min-w-0 sm:flex-1">
        <SettingValue value={row.value} type={meta.type} />
        {/* A div, not a p: object values render a <dl>. */}
        {pending && (
          <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-1 text-xs">
            <span>Proposed:</span>
            <SettingValue value={row.pending_value} type={meta.type} muted />
            <span>
              by {row.pending_by_name ?? 'an admin'} <RelativeTime value={row.pending_at} />
            </span>
          </div>
        )}
        <p className="text-muted-foreground mt-1 text-xs">
          {row.updated_by_name ? `Changed by ${row.updated_by_name} ` : 'Last changed '}
          <RelativeTime value={row.updated_at} />
        </p>
      </div>

      <ItemActions className="shrink-0 self-start">
        {readOnly ? (
          <Button variant="outline" size="sm" asChild>
            <Link href={'/feature-flags' as Route}>
              Feature flags
              <ArrowRightIcon />
            </Link>
          </Button>
        ) : locked ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onEdit(row)}
            aria-label={`See ${meta.label}`}
          >
            <EyeIcon />
            See the list
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onEdit(row)}
            aria-label={`Edit ${meta.label}`}
          >
            <PencilIcon />
            Edit
          </Button>
        )}
      </ItemActions>
    </Item>
  );
}
