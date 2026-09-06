'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { ArrowUpRightIcon, RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { JsonTree } from '@/components/admin/json-viewer';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import type { NotificationRow } from '../_lib/queries';

export interface NotificationSheetProps {
  row: NotificationRow;
  close: () => void;
  onResend: (row: NotificationRow) => void;
}

export function NotificationSheet({ row, close, onResend }: NotificationSheetProps) {
  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent className="w-full sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            <StatusBadge kind="channel" value={row.channel} />
            <span className="font-mono text-sm">{row.template_key}</span>
          </SheetTitle>
          <SheetDescription className="flex items-center gap-2">
            <StatusBadge kind="notification" value={row.status} dot />
            {row.created_at && <RelativeTime value={row.created_at} />}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-4">
          <DetailList columns={2}>
            <DetailItem label="Recipient">
              <UserChip name={row.user_name} phone={row.user_phone} />
            </DetailItem>
            <DetailItem label="Destination">
              <span className="break-all font-mono text-xs">{row.destination ?? '—'}</span>
            </DetailItem>
            <DetailItem label="Provider">{row.provider ?? '—'}</DetailItem>
            <DetailItem label="Provider ref">
              <span className="break-all font-mono text-xs">{row.provider_ref ?? '—'}</span>
            </DetailItem>
            <DetailItem label="Sent">
              {row.sent_at ? (
                <RelativeTime value={row.sent_at} />
              ) : (
                <span className="text-muted-foreground">Not sent yet</span>
              )}
            </DetailItem>
            {row.related_order_ref && (
              <DetailItem label="Order">
                <Link
                  href={`/orders/${row.related_order_id}` as Route}
                  onClick={close}
                  className="text-primary inline-flex items-center gap-1 hover:underline"
                >
                  #{row.related_order_ref}
                  <ArrowUpRightIcon className="size-3.5" />
                </Link>
              </DetailItem>
            )}
          </DetailList>

          {row.error && (
            <section className="flex flex-col gap-2">
              <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                Provider error
              </h3>
              <p className="border-destructive/20 bg-destructive/10 text-destructive whitespace-pre-wrap break-all rounded-lg border p-3 font-mono text-xs">
                {row.error}
              </p>
            </section>
          )}

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Payload
            </h3>
            <JsonTree value={row.payload} />
          </section>
        </div>

        <SheetFooter>
          <Button variant="outline" onClick={() => onResend(row)}>
            <RefreshCwIcon />
            Resend
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
