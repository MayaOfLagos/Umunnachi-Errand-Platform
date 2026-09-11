import Link from 'next/link';
import { ChevronRightIcon } from 'lucide-react';
import type { Database } from '@errand/db-types';
import {
  Card,
  CardActions,
  CardHeader,
  CardMeta,
  CardTitle,
  Rows,
  Row,
} from '@/components/oso/surface';
import { StatusPill } from '@/components/oso/status-pill';
import { Money } from '@/components/oso/display';
import { formatDistance, formatPercent } from '@/lib/format';
import type { CommissionColumns } from '@/lib/money';

/** The generated row plus the ten columns `20260911000003` appended to it. */
type ActiveDelivery = Database['public']['Views']['runner_active_delivery']['Row'] &
  Partial<CommissionColumns>;

/**
 * "If a job is live, the active delivery card takes over the whole screen
 * below the control" (`01-DESIGN.md` §9) — this replaces the stat grid
 * entirely rather than sitting beside it. The whole card is the link into the
 * step machine at `/delivery`, same pattern as `<StatCard href>`, so there is
 * no second amber button competing with the online control above it.
 */
export function ActiveDeliveryCard({ delivery }: { delivery: ActiveDelivery }) {
  const heading =
    delivery.step === 'to_pickup'
      ? `Picking up · ${delivery.pickup_name ?? 'the stall'}`
      : `Delivering to ${delivery.dropoff_label ?? 'the customer'}`;

  return (
    <Card className="relative">
      <Link href="/delivery" className="absolute inset-0 rounded-[inherit]">
        <span className="sr-only">Continue this delivery</span>
      </Link>
      <CardHeader>
        <div className="min-w-0">
          <CardTitle className="truncate">{heading}</CardTitle>
          <CardMeta>Order {delivery.ref}</CardMeta>
        </div>
        <CardActions>
          <StatusPill kind="order" value={delivery.status} />
        </CardActions>
      </CardHeader>
      <Rows>
        {/* Where the resolved rate is zero these two rows are not here at all —
            no line, no "0%", no evidence the machinery exists. */}
        {delivery.show_commission && (
          <>
            <Row label="Delivery fee" value={<Money kobo={delivery.runner_fee_kobo} />} />
            <Row
              label={`Errand${
                delivery.commission_rate_pct != null
                  ? ' ' + formatPercent(delivery.commission_rate_pct)
                  : ''
              }`}
              value={<Money kobo={delivery.commission_kobo} tone="debit" sign />}
            />
          </>
        )}
        {/* `payout_kobo` is what reaches the wallet; `earnings_kobo` is still
            the gross on this view and must not be the figure a rider reads. */}
        <Row
          label="You'll earn"
          value={
            <Money
              kobo={delivery.payout_kobo ?? delivery.earnings_kobo}
              tone="credit"
              sign={false}
            />
          }
        />
        <Row label="Distance" value={formatDistance(delivery.distance_meters)} />
      </Rows>
      <div className="text-ink-2 mt-3 flex items-center justify-between text-[14px] font-semibold">
        <span>Continue</span>
        <ChevronRightIcon className="size-[18px]" strokeWidth={2} aria-hidden />
      </div>
    </Card>
  );
}
