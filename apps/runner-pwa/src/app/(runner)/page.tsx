import { redirect } from 'next/navigation';
import { BanknoteIcon, RouteIcon, StarIcon } from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/oso/page-header';
import { StatTile } from '@/components/oso/stat-card';
import { Card } from '@/components/oso/surface';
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
function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-NG', { hour: 'numeric', hour12: false, timeZone: 'Africa/Lagos' })
      .format(new Date())
      .replace(/\D/g, ''),
  );
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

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
        title={`${greeting()}, ${firstName}`}
        description={today.market_day ? `${today.market_day} market day` : undefined}
      />

      <div className="flex flex-col gap-3">
        <TodayHero
          initialOnline={Boolean(today.is_online)}
          village={today.village_name}
          onlineSince={today.online_since}
        />

        {activeDelivery ? (
          <ActiveDeliveryCard delivery={activeDelivery} />
        ) : (
          <Card data-slot="today-stats" className="flex flex-col gap-4">
            <p className="text-label">Today</p>
            {/* Two figures that belong together, as inset tiles inside one card
                (§6 allows exactly this) rather than two cards side by side. */}
            <div className="grid grid-cols-2 gap-3">
              <StatTile
                icon={BanknoteIcon}
                tone="go"
                label="Earned"
                value={<Money kobo={today.earnings_today_kobo} size="value" />}
                hint={tripsHint(today.trips_today, today.tips_today_kobo)}
              />
              <StatTile
                icon={RouteIcon}
                label="Trips"
                value={<Figure>{formatNumber(today.trips_today)}</Figure>}
                hint={
                  today.trips_this_week != null
                    ? `${formatNumber(today.trips_this_week)} this week`
                    : undefined
                }
              />
            </div>
            <div className="border-edge flex items-center gap-3 border-t pt-4">
              <span
                aria-hidden
                className="bg-signal-wash text-signal-ink grid size-10 shrink-0 place-items-center rounded-[12px]"
              >
                <StarIcon className="size-[19px] fill-current" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-ink text-[15px] font-semibold">
                  Rating {formatRating(today.rating_avg)}
                </p>
                <p className="text-ink-3 text-[13px]">
                  From {formatNumber(today.ratings_count)} deliveries
                </p>
              </div>
            </div>
          </Card>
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
