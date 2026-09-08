'use client';

import type { Database } from '@errand/db-types';
import { HistoryIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import { Money } from '@/components/ahia/display';
import { RelativeTime } from '@/components/ahia/display-client';
import { EmptyState } from '@/components/ahia/states';
import { StatusBadge } from '@/components/ahia/status-badge';
import { Card, CardHeader, CardMeta, CardTitle, Rows } from '@/components/ahia/surface';
import { formatBankAccount } from '@/lib/providers/paystack';
import { cancelPayout } from '../_lib/actions';

export type PayoutRow = Database['public']['Views']['vendor_payouts']['Row'];

export function PayoutsHistory({ payouts }: { payouts: PayoutRow[] }) {
  return (
    <Card as="section">
      <CardHeader>
        <div>
          <CardTitle>Payout history</CardTitle>
          <CardMeta>Every payout you have requested</CardMeta>
        </div>
      </CardHeader>
      {payouts.length === 0 ? (
        <EmptyState
          variant="inline"
          size="sm"
          icon={HistoryIcon}
          title="No payouts yet"
          description="Request one once your balance clears the minimum."
        />
      ) : (
        <Rows>
          {payouts.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium">
                  {formatBankAccount(p.bank_name, p.account_last4)}
                </p>
                <p className="text-text-muted text-[12px]">
                  Requested <RelativeTime value={p.requested_at} />
                  {p.paid_at ? (
                    <>
                      {' '}
                      · Paid <RelativeTime value={p.paid_at} />
                    </>
                  ) : null}
                  {p.failure_reason ? ` · ${p.failure_reason}` : ''}
                </p>
              </div>
              <Money kobo={p.amount_kobo} className="shrink-0 font-semibold" />
              <StatusBadge kind="payout" value={p.status} dot />
              {p.status === 'pending' && p.id && (
                <ConfirmDialog
                  trigger={
                    <Button variant="outline" size="sm">
                      Cancel
                    </Button>
                  }
                  variant="destructive"
                  title="Cancel this payout?"
                  description="The reserved amount returns to your balance right away."
                  confirmLabel="Cancel payout"
                  onConfirm={() => cancelPayout({ id: p.id as string })}
                  successToast={{
                    title: 'Payout cancelled',
                    description: 'The amount is back in your balance.',
                  }}
                />
              )}
            </div>
          ))}
        </Rows>
      )}
    </Card>
  );
}
