'use client';

import Link from 'next/link';
import { ArrowUpRightIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { JsonDiff } from '@/components/admin/json-viewer';
import { RelativeTime } from '@/components/admin/relative-time';
import { UserChip } from '@/components/admin/user-chip';
import { entityHref, shortId } from '@/components/growth/entity-link';
import type { AuditLogRow } from '../_lib/queries';

export interface AuditLogSheetProps {
  row: AuditLogRow | null;
  onOpenChange: (open: boolean) => void;
}

export function AuditLogSheet({ row, onOpenChange }: AuditLogSheetProps) {
  const href = row ? entityHref(row.entity_type, row.entity_id) : null;

  return (
    <Sheet open={row !== null} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg">
        {row && (
          <>
            <SheetHeader>
              <SheetTitle className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="font-mono">
                  {row.action}
                </Badge>
              </SheetTitle>
              <SheetDescription>
                {row.created_at && <RelativeTime value={row.created_at} />}
                {row.entity_type && (
                  <>
                    {' · '}
                    {row.entity_type} {shortId(row.entity_id)}
                  </>
                )}
              </SheetDescription>
            </SheetHeader>

            <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-4">
              <section className="flex flex-col gap-2">
                <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                  Actor
                </h3>
                <UserChip name={row.actor_name} phone={row.actor_phone} />
              </section>

              {(row.ip_address || row.user_agent) && (
                <section className="flex flex-col gap-1.5 text-sm">
                  <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                    Request
                  </h3>
                  {row.ip_address && (
                    <div className="flex gap-2">
                      <span className="text-muted-foreground w-16 shrink-0">IP</span>
                      <span className="font-mono text-xs">{row.ip_address}</span>
                    </div>
                  )}
                  {row.user_agent && (
                    <div className="flex gap-2">
                      <span className="text-muted-foreground w-16 shrink-0">Agent</span>
                      <span className="text-muted-foreground break-all text-xs">
                        {row.user_agent}
                      </span>
                    </div>
                  )}
                </section>
              )}

              {href && (
                <Link
                  href={href}
                  className="text-primary inline-flex w-fit items-center gap-1 text-sm font-medium hover:underline"
                >
                  Open {row.entity_type}
                  <ArrowUpRightIcon className="size-3.5" />
                </Link>
              )}

              <section className="flex flex-col gap-2">
                <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                  Before / after
                </h3>
                <JsonDiff before={row.before} after={row.after} />
              </section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
