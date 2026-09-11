import { redirect } from 'next/navigation';
import { createServerClient } from '@errand/api-client/server';
import { n, pick } from '@/lib/money';
import { OfferTakeover } from './_components/offer-takeover';

/**
 * The offer takeover route (`01-DESIGN.md` §9). `<FooterNav>` hides itself
 * here on its own — nothing to opt out of.
 *
 * If there is no unexpired pending offer left by the time this renders (it
 * expired between the realtime push and the navigation, or the rider typed
 * the URL directly), there is nothing to take over: back to Today.
 *
 * `key={offer.id}` forces `<OfferTakeover>` to remount when the offer changes
 * (declining one of the seed's two demo offers reveals the other) so its
 * countdown state starts fresh rather than carrying over the previous offer's
 * timing.
 *
 * The one extra read is `runner_trip_earnings`, for `uncapped_kobo` — the
 * number behind "the cap saved you ₦700 on this one". Everything else the card
 * needs is already on the view as of `20260911000003`.
 */
export default async function OfferPage() {
  const sb = await createServerClient();
  const { data: offers } = await sb
    .from('runner_pending_offers')
    .select('*')
    .order('expires_at', { ascending: true })
    .limit(1);

  const offer = offers?.[0];
  if (!offer) redirect('/');

  let uncappedKobo: number | null = null;
  if (offer.order_id) {
    const { data } = await sb.rpc('runner_trip_earnings', { _order_id: offer.order_id });
    uncappedKobo = n(pick(data, 'uncapped_kobo'));
  }

  return <OfferTakeover key={offer.id} offer={offer} uncappedKobo={uncappedKobo} />;
}
