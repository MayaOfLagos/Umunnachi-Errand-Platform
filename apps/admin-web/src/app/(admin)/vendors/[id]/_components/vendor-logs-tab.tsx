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
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { EmptyState } from '@/components/admin/empty-state';
import { JsonTree } from '@/components/admin/json-viewer';
import { RelativeTime } from '@/components/admin/relative-time';
import { UserChip } from '@/components/admin/user-chip';
import { humanize } from '@/lib/status';
import type { VendorAuditLogRow } from '../_lib/queries';

const ATTENDANCE_ACTIONS = new Set(['stall.opened', 'stall.closed']);

type AttendanceFilter = 'all' | 'stall.opened' | 'stall.closed';

export function VendorLogsTab({ rows }: { rows: VendorAuditLogRow[] }) {
  const [attendance, setAttendance] = React.useState<AttendanceFilter>('all');
  const [action, setAction] = React.useState('all');
  const [actor, setActor] = React.useState('all');
  const [detail, setDetail] = React.useState<VendorAuditLogRow | null>(null);

  const actions = React.useMemo(
    () =>
      Array.from(new Set(rows.map((r) => r.action).filter((a): a is string => Boolean(a)))).sort(),
    [rows],
  );
  const actors = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows) if (r.actor_id) map.set(r.actor_id, r.actor_name ?? 'Unknown admin');
    return Array.from(map.entries());
  }, [rows]);

  const filtered = rows.filter((r) => {
    if (attendance !== 'all' && r.action !== attendance) return false;
    if (attendance === 'all' && action !== 'all' && r.action !== action) return false;
    if (actor !== 'all' && r.actor_id !== actor) return false;
    return true;
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          value={attendance}
          onValueChange={(v) => v && setAttendance(v as AttendanceFilter)}
          variant="outline"
        >
          <ToggleGroupItem value="all">All events</ToggleGroupItem>
          <ToggleGroupItem value="stall.opened">Stall opened</ToggleGroupItem>
          <ToggleGroupItem value="stall.closed">Stall closed</ToggleGroupItem>
        </ToggleGroup>

        <Select value={action} onValueChange={setAction} disabled={attendance !== 'all'}>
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

        <Select value={actor} onValueChange={setActor}>
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="Actor" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All actors</SelectItem>
            {actors.map(([id, name]) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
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
                <TableHead className="bg-muted/40">IP</TableHead>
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
                    <UserChip size="sm" name={row.actor_name} phone={row.actor_phone} />
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={
                        ATTENDANCE_ACTIONS.has(row.action ?? '') ? 'font-mono text-xs' : undefined
                      }
                    >
                      {row.action}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {row.entity_type ? humanize(row.entity_type) : '—'}
                  </TableCell>
                  <TableCell className="text-muted-foreground font-mono text-xs">
                    {row.ip ?? '—'}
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
              <UserChip name={detail?.actor_name} phone={detail?.actor_phone} />
              {detail?.actor_role && (
                <span className="text-muted-foreground text-xs">Role: {detail.actor_role}</span>
              )}
            </section>

            {(detail?.ip || detail?.user_agent) && (
              <section className="flex flex-col gap-1.5 text-sm">
                <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                  Request
                </h3>
                {detail?.ip && (
                  <div className="flex gap-2">
                    <span className="text-muted-foreground w-16 shrink-0">IP</span>
                    <span className="font-mono text-xs">{detail.ip}</span>
                  </div>
                )}
                {detail?.user_agent && (
                  <div className="flex gap-2">
                    <span className="text-muted-foreground w-16 shrink-0">Agent</span>
                    <span className="text-muted-foreground break-all text-xs">
                      {detail.user_agent}
                    </span>
                  </div>
                )}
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
