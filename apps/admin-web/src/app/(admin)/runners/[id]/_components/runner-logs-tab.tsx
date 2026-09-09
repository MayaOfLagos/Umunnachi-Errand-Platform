'use client';

import * as React from 'react';
import { ScrollTextIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EmptyState } from '@/components/admin/empty-state';
import { JsonTree } from '@/components/admin/json-viewer';
import { RelativeTime } from '@/components/admin/relative-time';
import { UserChip } from '@/components/admin/user-chip';
import { humanize } from '@/lib/status';
import type { RunnerAuditLogRow } from '../_lib/queries';

const ACTOR_ROLE_LABEL: Record<RunnerAuditLogRow['actor_role'], string> = {
  system: 'System',
  rider: 'The runner',
  admin: 'Admin',
};

export function RunnerLogsTab({ rows }: { rows: RunnerAuditLogRow[] }) {
  const [action, setAction] = React.useState('all');
  const [actorRole, setActorRole] = React.useState('all');
  const [detail, setDetail] = React.useState<RunnerAuditLogRow | null>(null);

  const actions = React.useMemo(
    () =>
      Array.from(new Set(rows.map((r) => r.action).filter((a): a is string => Boolean(a)))).sort(),
    [rows],
  );

  const filtered = rows.filter((r) => {
    if (action !== 'all' && r.action !== action) return false;
    if (actorRole !== 'all' && r.actor_role !== actorRole) return false;
    return true;
  });

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={ScrollTextIcon}
        title="No activity yet"
        description="Going online, offers, deliveries, payouts and admin actions on this runner show up here."
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={action} onValueChange={setAction}>
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="Action" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All actions</SelectItem>
            {actions.map((a) => (
              <SelectItem key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={actorRole} onValueChange={setActorRole}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="Actor" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All actors</SelectItem>
            <SelectItem value="rider">The runner</SelectItem>
            <SelectItem value="admin">Admin</SelectItem>
            <SelectItem value="system">System</SelectItem>
          </SelectContent>
        </Select>

        <span className="text-muted-foreground ml-auto text-xs">
          {filtered.length} of {rows.length} events
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ScrollTextIcon}
          title="No events match"
          description="Try a different filter, or clear them to see everything."
        />
      ) : (
        <div className="bg-card overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="bg-muted/40">When</TableHead>
                <TableHead className="bg-muted/40">Actor</TableHead>
                <TableHead className="bg-muted/40">Action</TableHead>
                <TableHead className="bg-muted/40">Entity</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => setDetail(row)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setDetail(row);
                  }}
                >
                  <TableCell className="text-muted-foreground text-xs">
                    <RelativeTime value={row.created_at} />
                  </TableCell>
                  <TableCell>
                    {row.actor_name || row.actor_phone ? (
                      <UserChip size="sm" name={row.actor_name} phone={row.actor_phone} />
                    ) : (
                      <span className="text-muted-foreground text-xs">
                        {ACTOR_ROLE_LABEL[row.actor_role]}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{row.action}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {row.entity_type ? humanize(row.entity_type) : '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Sheet open={detail !== null} onOpenChange={(open) => !open && setDetail(null)}>
        <SheetContent className="w-full sm:max-w-lg">
          <SheetHeader>
            <SheetTitle className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono">
                {detail?.action}
              </Badge>
            </SheetTitle>
            <SheetDescription>
              {detail?.created_at && <RelativeTime value={detail.created_at} />}
              {detail?.entity_type && (
                <>
                  {' · '}
                  {humanize(detail.entity_type)}
                </>
              )}
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-4">
            <section className="flex flex-col gap-2">
              <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                Actor
              </h3>
              {detail?.actor_name || detail?.actor_phone ? (
                <UserChip name={detail?.actor_name} phone={detail?.actor_phone} />
              ) : (
                <span className="text-sm">
                  {detail ? ACTOR_ROLE_LABEL[detail.actor_role] : '—'}
                </span>
              )}
            </section>

            {detail?.user_agent && (
              <section className="flex flex-col gap-1.5 text-sm">
                <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                  Request
                </h3>
                <span className="text-muted-foreground break-all text-xs">{detail.user_agent}</span>
              </section>
            )}

            <section className="flex flex-col gap-2">
              <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                Meta
              </h3>
              <JsonTree value={detail?.meta ?? {}} />
            </section>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
