'use client';

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { ArrowUpRightIcon, ChevronRightIcon } from 'lucide-react';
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
import { ErrorState } from '@/components/admin/error-state';
import { JsonTree } from '@/components/admin/json-viewer';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { MonoRef } from '@/components/money/mono-ref';
import { ProviderBadge } from '@/components/money/provider-badge';
import { humanize } from '@/lib/status';
import { loadPaymentDetail, type PaymentDetail } from '../_lib/actions';
import type { PaymentRow } from '../_lib/queries';

export interface PaymentSheetProps {
  row: PaymentRow;
  close: () => void;
}

export function PaymentSheet({ row, close }: PaymentSheetProps) {
  const [detail, setDetail] = React.useState<PaymentDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetail(null);
    loadPaymentDetail({ id: row.id ?? '' }).then((result) => {
      if (cancelled) return;
      if (!result.ok) setError(result.error);
      else setDetail(result.data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [row.id]);

  // Refunds are always credited to the customer's naira wallet, so "net" only means anything
  // when the charge was in naira too. Subtracting kobo from a GBP intent's pence would be a
  // number with no meaning, rendered with a ₦ in front of it.
  const isNaira = row.currency === 'NGN' || row.currency == null;
  const refundedKobo = row.refunded_kobo ?? 0;
  const netKobo = (row.amount_minor ?? 0) - refundedKobo;
  const showNet = isNaira && refundedKobo > 0;

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent className="w-full sm:max-w-xl">
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            <Money kobo={row.amount_minor} className="text-lg font-semibold" />
            {row.currency && row.currency !== 'NGN' && (
              <span className="text-muted-foreground text-xs font-normal">{row.currency}</span>
            )}
            <StatusBadge kind="payment" value={row.status} />
          </SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-2">
            <ProviderBadge provider={row.provider} />
            <MonoRef value={row.external_ref} label="Payment reference" truncate={false} />
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-4">
          {row.failure_reason && (
            <ErrorState
              variant="inline"
              title="The provider declined this payment"
              message={row.failure_reason}
            />
          )}

          <DetailList columns={2}>
            <DetailItem label="Customer">
              <UserChip name={row.user_name} phone={row.user_phone} />
            </DetailItem>
            <DetailItem label="Purpose">{humanize(row.purpose)}</DetailItem>
            <DetailItem label="Amount">
              <Money kobo={row.amount_minor} />
            </DetailItem>
            <DetailItem
              label="Refunded"
              hint={
                showNet ? (
                  <>
                    net <Money kobo={netKobo} />
                  </>
                ) : undefined
              }
            >
              {refundedKobo > 0 ? (
                <Money kobo={refundedKobo} />
              ) : (
                <span className="text-muted-foreground">None</span>
              )}
            </DetailItem>
            <DetailItem label="Created">
              <RelativeTime value={row.created_at} />
            </DetailItem>
            <DetailItem label="Authorized">
              {row.authorized_at ? <RelativeTime value={row.authorized_at} /> : '—'}
            </DetailItem>
            <DetailItem label="Captured">
              {row.captured_at ? <RelativeTime value={row.captured_at} /> : '—'}
            </DetailItem>
            <DetailItem label="Settled">
              {row.settled_at ? <RelativeTime value={row.settled_at} /> : '—'}
            </DetailItem>
            {row.refunded_at && (
              <DetailItem label="Refunded at">
                <RelativeTime value={row.refunded_at} />
              </DetailItem>
            )}
            <DetailItem label="Intent ID" span>
              <MonoRef value={row.id} label="Intent ID" truncate={false} />
            </DetailItem>
          </DetailList>

          {row.order_id && (
            <section className="flex flex-col gap-2">
              <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
                Order
              </h3>
              <Link
                href={`/orders/${row.order_id}` as Route}
                onClick={close}
                className="hover:bg-accent flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
              >
                <span className="font-mono text-xs">#{row.order_ref}</span>
                <StatusBadge kind="order" value={row.order_status} />
                <Money kobo={row.order_total_kobo} className="ml-auto" />
                <ChevronRightIcon className="text-muted-foreground size-4" />
              </Link>
            </section>
          )}

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Provider events{' '}
              {row.events_count != null && (
                <span className="text-muted-foreground/70">({row.events_count})</span>
              )}
            </h3>
            {loading ? (
              <p className="text-muted-foreground text-sm">Loading events…</p>
            ) : error ? (
              <ErrorState variant="inline" message={error} />
            ) : detail && detail.events.length > 0 ? (
              <ol className="flex flex-col gap-3">
                {detail.events.map((event) => (
                  <li key={event.id} className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{humanize(event.type)}</span>
                      {event.to_status && <StatusBadge kind="payment" value={event.to_status} />}
                      <RelativeTime
                        value={event.created_at}
                        className="text-muted-foreground ml-auto text-xs"
                      />
                    </div>
                    {event.raw_payload != null && (
                      <JsonTree
                        value={event.raw_payload}
                        defaultExpandedDepth={1}
                        maxHeightClassName="max-h-48"
                      />
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-muted-foreground text-sm">
                No provider events recorded for this payment.
              </p>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Refunds against this payment
            </h3>
            {loading ? (
              <p className="text-muted-foreground text-sm">Loading refunds…</p>
            ) : error ? null : detail && detail.refunds.length > 0 ? (
              <ul className="flex flex-col gap-1.5">
                {detail.refunds.map((refund) => (
                  <li key={refund.id} className="flex items-center gap-2 text-sm">
                    <Money kobo={refund.amount_kobo} />
                    <StatusBadge kind="transaction" value={refund.status} />
                    <span className="text-muted-foreground truncate text-xs">
                      {refund.reason ?? '—'}
                    </span>
                    <RelativeTime
                      value={refund.created_at}
                      className="text-muted-foreground ml-auto shrink-0 text-xs"
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">
                Nothing refunded against this payment.
              </p>
            )}
          </section>
        </div>

        <SheetFooter className="flex-row flex-wrap gap-2">
          {row.order_id && (
            <Button variant="outline" asChild>
              <Link href={`/orders/${row.order_id}` as Route} onClick={close}>
                View order
                <ArrowUpRightIcon />
              </Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link
              href={`/refunds?q=${encodeURIComponent(row.order_ref ?? '')}` as Route}
              onClick={close}
            >
              Refunds for this order
            </Link>
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
