'use client';

import type { ReactNode } from 'react';
import { StallControl } from '@/components/ahia/stall-control';
import { useVendorShell } from '@/components/ahia/vendor-provider';
import { isMarketDay, marketDayFor } from '@/lib/market-day';
import { cn } from '@/lib/utils';

export interface MarketDayHeroProps {
  /** `vendor_dashboard_today.market_day` when you have it; computed locally otherwise. */
  marketDay?: string | null;
  /** One sentence of what needs attention: "3 orders waiting for you". */
  attention?: ReactNode;
  /** Hide the phone-size stall control under the line (default shown). */
  withControl?: boolean;
  className?: string;
}

/**
 * The loud line. Today's market day and the stall state in one bold sentence, a quiet
 * status beneath, and on phones the stall control as a full-width pill under it.
 * Settles in once on first paint (`animate-rise`); nothing else on the page animates.
 */
export function MarketDayHero({
  marketDay,
  attention,
  withControl = true,
  className,
}: MarketDayHeroProps) {
  const { vendor } = useVendorShell();
  const day = isMarketDay(marketDay) ? marketDay : marketDayFor();
  const isOpen = vendor.isOpen;

  const status =
    attention ??
    (vendor.status === 'suspended'
      ? 'Your stall is suspended. Talk to Errand support to reopen.'
      : vendor.status === 'pending_review'
        ? 'Errand is reviewing your stall. You can get your menu ready meanwhile.'
        : isOpen
          ? 'Nothing waiting. Enjoy the quiet.'
          : 'Open the stall to start taking orders.');

  return (
    <section data-slot="market-day-hero" className={cn('animate-rise', className)}>
      <p className="text-meta">Market day · {vendor.displayName}</p>
      <h1 className="text-hero mt-1 text-balance" suppressHydrationWarning>
        {day} · your stall is{' '}
        <span className={isOpen ? 'text-good-ink' : 'text-text-muted'}>
          {isOpen ? 'open' : 'closed'}
        </span>
      </h1>
      <p className="text-body text-text-muted mt-2 max-w-prose">{status}</p>
      {withControl && <StallControl size="full" className="mt-4 md:hidden" />}
    </section>
  );
}
