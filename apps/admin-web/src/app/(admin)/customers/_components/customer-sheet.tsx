'use client';

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { ArrowUpRightIcon, BanIcon, WalletIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { CopyButton } from '@/components/admin/copy-button';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { ErrorState } from '@/components/admin/error-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { formatNumber } from '@/lib/format';
import { loadCustomerDetail, type CustomerDetail } from '../_lib/actions';
import type { CustomerRow } from '../_lib/queries';

export interface CustomerSheetProps {
  row: CustomerRow;
  close: () => void;
  onCreditWallet: (row: CustomerRow) => void;
  onBan: (row: CustomerRow) => void;
}

export function CustomerSheet({ row, close, onCreditWallet, onBan }: CustomerSheetProps) {
  const [detail, setDetail] = React.useState<CustomerDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetail(null);
    loadCustomerDetail({ id: row.id ?? '' }).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setError(result.error);
      } else {
        setDetail(result.data);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [row.id]);

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent className="w-full sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            <UserChip name={row.name} phone={row.phone} email={row.email} />
          </SheetTitle>
          <SheetDescription className="flex items-center gap-2">
            <StatusBadge tone={row.is_banned ? 'destructive' : 'success'}>
              {row.is_banned ? 'Banned' : 'Active'}
            </StatusBadge>
            <span>
              Joined <RelativeTime value={row.joined_at} />
            </span>
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-5 overflow-y-auto px-4 pb-4">
          <DetailList columns={2}>
            <DetailItem label="Village">{row.village_name ?? '—'}</DetailItem>
            <DetailItem label="Wallet balance">
              <Money kobo={row.wallet_balance_kobo} />
            </DetailItem>
            <DetailItem label="Orders">{formatNumber(row.orders_count)}</DetailItem>
            <DetailItem label="Lifetime value">
              <Money kobo={row.ltv_kobo} />
            </DetailItem>
            <DetailItem label="Referral code">
              {row.referral_code ? (
                <span className="inline-flex items-center gap-1 font-mono text-xs">
                  {row.referral_code}
                  <CopyButton value={row.referral_code} label="Copy referral code" />
                </span>
              ) : (
                '—'
              )}
            </DetailItem>
            <DetailItem label="Referred">
              {formatNumber(row.referrals_count)} {row.referrals_count === 1 ? 'person' : 'people'}
            </DetailItem>
            {row.is_banned && row.banned_reason && (
              <DetailItem label="Ban reason" span>
                {row.banned_reason}
              </DetailItem>
            )}
          </DetailList>

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Last 5 orders
            </h3>
            {loading ? (
              <p className="text-muted-foreground text-sm">Loading…</p>
            ) : error ? (
              <ErrorState variant="inline" message={error} />
            ) : detail && detail.orders.length > 0 ? (
              <ul className="flex flex-col gap-1.5">
                {detail.orders.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-2 text-sm">
                    <Link
                      href={`/orders/${o.id}` as Route}
                      onClick={close}
                      className="text-primary inline-flex items-center gap-1 font-mono text-xs hover:underline"
                    >
                      #{o.ref}
                      <ArrowUpRightIcon className="size-3" />
                    </Link>
                    <StatusBadge kind="order" value={o.status} />
                    <Money kobo={o.total_kobo} className="ml-auto" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">No orders yet.</p>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Last 10 wallet transactions
            </h3>
            {loading ? (
              <p className="text-muted-foreground text-sm">Loading…</p>
            ) : error ? null : detail && detail.walletTx.length > 0 ? (
              <ul className="flex flex-col gap-1.5">
                {detail.walletTx.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-muted-foreground text-xs capitalize">{t.type}</span>
                    <RelativeTime value={t.created_at} className="text-muted-foreground text-xs" />
                    <Money kobo={t.amount_kobo} tone="auto" className="ml-auto" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">No wallet activity yet.</p>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              Who they referred
            </h3>
            {loading ? (
              <p className="text-muted-foreground text-sm">Loading…</p>
            ) : error ? null : detail && detail.referrals.length > 0 ? (
              <ul className="flex flex-col gap-1.5">
                {detail.referrals.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate">{r.invitee_name ?? 'Someone'}</span>
                    <StatusBadge kind="referral" value={r.status} />
                    {r.reward_kobo != null && r.reward_kobo > 0 && (
                      <Money kobo={r.reward_kobo} tone="credit" className="ml-auto" />
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">Nobody yet.</p>
            )}
          </section>
        </div>

        <SheetFooter className="flex-row flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href={`/orders-all?customer=${row.id}` as Route} onClick={close}>
              View orders
            </Link>
          </Button>
          <Button variant="outline" onClick={() => onCreditWallet(row)}>
            <WalletIcon />
            Credit wallet
          </Button>
          <Button variant={row.is_banned ? 'outline' : 'destructive'} onClick={() => onBan(row)}>
            <BanIcon />
            {row.is_banned ? 'Unban' : 'Ban'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
