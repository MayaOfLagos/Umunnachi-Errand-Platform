'use client';

import type { Database } from '@errand/db-types';
import { HistoryIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDrawer } from '@/components/oso/confirm-drawer';
import { Money, RelativeTime } from '@/components/oso/display';
import { EmptyState } from '@/components/oso/states';
import { StatusPill } from '@/components/oso/status-pill';
import { Card, CardHeader, CardMeta, CardTitle, Rows } from '@/components/oso/surface';
import { formatBankAccount } from '@/lib/providers/paystack';
import { formatNaira } from '@/lib/format';
import type { PayoutMoneyColumns } from '@/lib/money';
import { cancelPayout } from '../_lib/actions';

/** The generated row plus the speed and fee `20260911000008` appends. */
export type PayoutRow = Database['public']['Views']['runner_payouts']['Row'] &
  Partial<PayoutMoneyColumns>;

export function PayoutsHistory({ payouts }: { payouts: PayoutRow[] }) {
  return (
    <Card as="section">
      <CardHeader>
        <div>
          <CardTitle>Payout history</CardTitle>
          <CardMeta>Every withdrawal you have requested</CardMeta>
        </div>
      </CardHeader>

      {payouts.length === 0 ? (
        <EmptyState
          variant="inline"
          icon={HistoryIcon}
          title="No payouts yet"
          description="Request one once your balance clears the minimum."
        />
      ) : (
        <Rows>
          {payouts.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-ink truncate text-[15px] font-medium">
                  {formatBankAccount(p.bank_name, p.account_last4)}
                </p>
                <p className="text-ink-3 truncate text-[13px]">
                  Requested <RelativeTime value={p.requested_at} />
                  {p.paid_at ? (
                    <>
                      {' '}
                      · Paid <RelativeTime value={p.paid_at} />
                    </>
                  ) : null}
                  {p.failure_reason ? ` · ${p.failure_reason}` : ''}
                </p>
                {/* Only on a payout that actually cost something. A "Standard ·
                    free" line on every row would be noise. */}
                {p.speed === 'instant' && (
                  <p className="text-ink-3 truncate text-[13px]">
                    Instant
                    {(p.fee_kobo ?? 0) > 0 ? ` · ${formatNaira(p.fee_kobo)} fee` : ' · no fee'}
                  </p>
                )}
              </div>
              {/* Full width on mobile so it wraps to its own line rather than
                  crushing the bank label above into an unreadable sliver. */}
              <div className="flex w-full shrink-0 items-center justify-between gap-3 sm:w-auto sm:justify-end">
                <div className="flex items-center gap-2">
                  <Money kobo={p.amount_kobo} size="inline" className="font-semibold" />
                  <StatusPill kind="payout" value={p.status} />
                </div>
                {p.is_cancellable && p.id && (
                  <ConfirmDrawer
                    trigger={<Button variant="outline">Cancel</Button>}
                    title="Cancel this payout?"
                    description="The reserved amount returns to your balance right away."
                    confirmLabel="Yes, cancel this payout"
                    cancelLabel="No, leave it"
                    onConfirm={() => cancelPayout({ payout_id: p.id as string })}
                    successToast={{
                      title: 'Payout cancelled',
                      description: 'The amount is back in your balance.',
                    }}
                  />
                )}
              </div>
            </div>
          ))}
        </Rows>
      )}
    </Card>
  );
}
