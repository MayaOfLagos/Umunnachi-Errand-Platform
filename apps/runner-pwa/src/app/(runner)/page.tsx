import { redirect } from 'next/navigation';
import { BanknoteIcon, RouteIcon, StarIcon } from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/oso/page-header';
import { StatCard, StatGrid } from '@/components/oso/stat-card';
import { Money, Figure } from '@/components/oso/display';
import { ErrorState } from '@/components/oso/states';
import { formatNumber, formatRating } from '@/lib/format';
import { TodayHero } from './_components/today-hero';
import { ActiveDeliveryCard } from './_components/active-delivery-card';
import { OfferGate } from './_components/offer-gate';
import { LocationPinger } from './_components/location-pinger';

/**
 * Today (`/`) — the four answers a rider needs, in this order (`01-DESIGN.md`
 * §1): am I online, is there a job, what next, what have I made. The online
 * control answers the first two; the area below answers the third and fourth,
 * whichever is live right now.
 *
 * A pending offer is time-critical, so it is not something the rider discovers
 * by looking at the page — if `runner_today` already shows one waiting,
 * they are sent straight to `/offer` before this ever paints. An offer that
 * arrives *while* they are looking at Today is `<OfferGate>`'s job, over
 * realtime.
 */
export default async function TodayPage() {
  const sb = await createServerClient();
  const { data: today, error } = await sb.from('runner_today').select('*').maybeSingle();

  if (error || !today) {
    return (
      <>
        <PageHeader title="Today" />
        <ErrorState message="Could not load your account. Pull down to try again, or check your connection." />
      </>
    );
  }

  if ((today.pending_offers_count ?? 0) > 0) {
    redirect('/offer');
  }

  // The card below needs the full ride (stall, destination, distance) that
  // `runner_today` does not carry — one extra cheap view read, only when a
  // delivery is actually live.
  const activeDelivery = today.active_order_id
    ? (await sb.from('runner_active_delivery').select('*').maybeSingle()).data
    : null;

  const firstName = today.name?.split(' ')[0] ?? 'Rider';

  return (
    <>
      <PageHeader
        title="Today"
        description={`${firstName} · ${today.market_day ?? ''} market day`}
      />

      <div className="flex flex-col gap-5">
        <TodayHero initialOnline={Boolean(today.is_online)} />

        {activeDelivery ? (
          <ActiveDeliveryCard delivery={activeDelivery} />
        ) : (
          <StatGrid>
            <StatCard
              title="Earnings today"
              value={<Money kobo={today.earnings_today_kobo} size="value" />}
              hint={tripsHint(today.trips_today, today.tips_today_kobo)}
              icon={BanknoteIcon}
              tone="go"
            />
            <StatCard
              title="Trips today"
              value={<Figure>{formatNumber(today.trips_today)}</Figure>}
              hint={
                today.trips_this_week != null
                  ? `${formatNumber(today.trips_this_week)} this week`
                  : undefined
              }
              icon={RouteIcon}
            />
            <StatCard
              title="Rating"
              value={<Figure>{formatRating(today.rating_avg)}</Figure>}
              hint={`From ${formatNumber(today.ratings_count)} deliveries`}
              icon={StarIcon}
            />
          </StatGrid>
        )}
      </div>

      <OfferGate runnerId={today.runner_id ?? ''} />
      <LocationPinger online={Boolean(today.is_online)} />
    </>
  );
}

function tripsHint(trips: number | null, tips: number | null): string {
  const n = trips ?? 0;
  const base = `${n} trip${n === 1 ? '' : 's'}`;
  return tips && tips > 0 ? `${base} · tips included` : base;
}
