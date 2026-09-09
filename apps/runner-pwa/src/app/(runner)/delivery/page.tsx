import { redirect } from 'next/navigation';
import { createServerClient } from '@errand/api-client/server';
import { DeliveryStepMachine } from './_components/delivery-step-machine';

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
export default async function DeliveryPage() {
  const sb = await createServerClient();
  const { data: delivery } = await sb.from('runner_active_delivery').select('*').maybeSingle();

  if (!delivery || !delivery.order_id || !delivery.runner_id) redirect('/');

  return (
    <DeliveryStepMachine
      key={delivery.order_id}
      delivery={delivery}
      runnerId={delivery.runner_id}
    />
  );
}
