import type { Database } from '@errand/db-types';
import { ReceiptTextIcon } from 'lucide-react';
import { Money } from '@/components/ahia/display';
import { RelativeTime } from '@/components/ahia/display-client';
import { EmptyState } from '@/components/ahia/states';
import { StatusBadge } from '@/components/ahia/status-badge';
import { Card, CardHeader, CardMeta, CardTitle, Rows } from '@/components/ahia/surface';
import { paymentStatusMeta } from '../_lib/copy';

export type PaymentRow = Database['public']['Views']['vendor_subscription_history']['Row'];

export function PaymentHistory({ payments }: { payments: PaymentRow[] }) {
  return (
    <Card as="section">
      <CardHeader>
        <div>
          <CardTitle>Payment history</CardTitle>
          <CardMeta>Every subscription charge, applied or attempted</CardMeta>
        </div>
      </CardHeader>
      {payments.length === 0 ? (
        <EmptyState
          variant="inline"
          size="sm"
          icon={ReceiptTextIcon}
          title="No payments yet"
          description="Subscribe to a paid plan and charges show up here."
        />
      ) : (
        <Rows>
          {payments.map((p) => {
            const meta = paymentStatusMeta(p.status);
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-medium">{p.plan_name ?? 'Subscription'}</p>
                  <p className="text-text-muted text-[12px]">
                    {p.paid_at ? (
                      <>
                        Paid <RelativeTime value={p.paid_at} />
                      </>
                    ) : (
                      <>
                        Attempted <RelativeTime value={p.created_at} />
                      </>
                    )}
                  </p>
                </div>
                <Money kobo={p.amount_kobo} className="shrink-0 font-semibold" />
                <StatusBadge tone={meta.tone} dot>
                  {meta.label}
                </StatusBadge>
              </div>
            );
          })}
        </Rows>
      )}
    </Card>
  );
}
