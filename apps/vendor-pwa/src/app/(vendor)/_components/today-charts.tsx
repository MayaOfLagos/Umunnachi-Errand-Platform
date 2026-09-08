'use client';

/**
 * `TrendChart`/`BarsChart` are client components whose `format`/`tooltipFormat` props are
 * plain functions — those cannot cross the server→client boundary as props (RSC only
 * allows serialisable data or "use server" actions). So this thin client wrapper takes
 * only serialisable data from the (server) Today page and supplies the formatters itself.
 */
import { WalletIcon, ClipboardListIcon } from 'lucide-react';
import { BarsChart, TrendChart } from '@/components/ahia/chart';
import { EmptyState } from '@/components/ahia/states';
import { compactNaira, formatNaira } from '@/lib/format';

export function RevenueTrendChart({ data }: { data: { label: string; value: number }[] }) {
  if (!data.some((d) => d.value > 0)) {
    return (
      <EmptyState
        variant="inline"
        size="sm"
        icon={WalletIcon}
        title="No sales yet this week"
        description="Delivered orders build this chart day by day."
      />
    );
  }
  return <TrendChart data={data} name="Sales" format={compactNaira} tooltipFormat={formatNaira} />;
}

export function OrdersByHourChart({
  data,
  hasData,
}: {
  data: { label: string; value: number }[];
  hasData: boolean;
}) {
  if (!hasData) {
    return (
      <EmptyState
        variant="inline"
        size="sm"
        icon={ClipboardListIcon}
        title="No orders yet today"
        description="They land here the moment a customer places one."
      />
    );
  }
  return <BarsChart data={data} name="Orders" tickInterval={1} />;
}
