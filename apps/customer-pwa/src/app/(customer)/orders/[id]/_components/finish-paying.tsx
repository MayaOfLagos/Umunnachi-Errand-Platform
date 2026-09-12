'use client';

/**
 * The way out of an order sitting at `created`.
 *
 * A card customer who closes the Paystack tab leaves one behind: real, priced,
 * invisible to the vendor, nothing charged. The tracking page used to say so
 * honestly and then stop, which is a dead end — the customer can see the
 * problem and do nothing about it.
 *
 * `place_order` cannot be replayed to rescue it: a replay needs the original
 * idempotency key and the browser threw that away on navigation. Ekene built
 * `customer_resume_payment` for exactly this, in answer to my request in
 * `05-REQUESTS.md`; this is the button on the other end of it.
 *
 * `window.location.assign` rather than a router push, because the destination
 * is Paystack and not a route in this app — the same hand-off the checkout page
 * makes.
 */
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { resumePayment } from '@/app/(customer)/_lib/payment-actions';
import { formatNaira } from '@/lib/format';

export function FinishPaying({ orderId, totalKobo }: { orderId: string; totalKobo: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [leaving, setLeaving] = useState(false);

  function go() {
    start(async () => {
      const res = await resumePayment(orderId);

      if (!res.ok) {
        toast.error(res.message ?? 'We could not reopen the payment.');
        return;
      }
      if (!res.data.resumable) {
        // The order moved on while this page was open — a webhook landed, or
        // somebody cancelled it. Re-read rather than argue with the server.
        toast.info('This order has moved on.', { description: res.data.reason });
        router.refresh();
        return;
      }
      if (res.data.authorization_url) {
        setLeaving(true);
        window.location.assign(res.data.authorization_url);
        return;
      }
      toast.info('Your bank has not given us a link yet. Try again in a moment.');
      router.refresh();
    });
  }

  return (
    <Button
      size="md"
      className="mt-4 w-full"
      loading={pending || leaving}
      onClick={go}
      leftIcon={<CreditCard className="h-4 w-4" />}
    >
      {leaving ? 'Taking you to your bank…' : `Finish paying ${formatNaira(totalKobo)}`}
    </Button>
  );
}
