import { redirect } from 'next/navigation';
import { createServerClient } from '@errand/api-client/server';
import { DeliveryStepMachine } from './_components/delivery-step-machine';
import { CancelWatch } from './_components/cancel-watch';

/**
 * The active-delivery takeover (`01-DESIGN.md` §9). `<FooterNav>` hides here
 * on its own, same as `/offer`.
 *
 * Reached from the active-delivery card on Today, or straight from an
 * accepted offer. If there is nothing live for this rider by the time it
 * renders — delivered from another tab, reassigned by admin, the URL typed
 * by hand — there is nothing to run the step machine on: back to Today.
 *
 * `key={delivery.order_id}` remounts the step machine for a genuinely
 * different order (finish one delivery, immediately pick up another); a
 * `step` change on the *same* order is handled inside the component itself,
 * because the rider's typed-but-unsubmitted code should not vanish on an
 * unrelated re-render.
 */

/**
 * How recently a cancel still counts as "you were just carrying this".
 *
 * The care build gave the customer and the stall the ability to cancel, and
 * `runner_active_delivery` answers that by returning no row — indistinguishable,
 * from here, from a rider who typed the URL with nothing on. So before falling
 * back to Today, look for a job this rider was holding that was cancelled a few
 * minutes ago and explain it instead.
 *
 * Half an hour is the rider's own memory of it: they were riding, they looked
 * down, the screen had changed. Older than that and the job belongs in Trips
 * like any other, not on a takeover screen demanding to be dismissed.
 */
const JUST_CANCELLED_MS = 30 * 60 * 1000;

export default async function DeliveryPage() {
  const sb = await createServerClient();
  const { data: delivery } = await sb.from('runner_active_delivery').select('*').maybeSingle();

  if (!delivery || !delivery.order_id || !delivery.runner_id) {
    // `runner_trips` is `security_invoker` and already scoped to this rider, and
    // `orders.runner_id` is only ever set by a rider accepting an offer — so a
    // row here is a job that really was theirs.
    const { data: cancelled } = await sb
      .from('runner_trips')
      .select('order_id, cancelled_at')
      .eq('outcome', 'cancelled')
      .not('cancelled_at', 'is', null)
      .gte('cancelled_at', new Date(Date.now() - JUST_CANCELLED_MS).toISOString())
      .order('cancelled_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (cancelled?.order_id) redirect(`/delivery/cancelled/${cancelled.order_id}`);
    redirect('/');
  }

  return (
    <>
      <DeliveryStepMachine
        key={delivery.order_id}
        delivery={delivery}
        runnerId={delivery.runner_id}
      />
      <CancelWatch orderId={delivery.order_id} />
    </>
  );
}
