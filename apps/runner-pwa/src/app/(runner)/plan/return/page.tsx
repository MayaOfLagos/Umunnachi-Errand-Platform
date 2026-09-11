import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CircleCheckIcon, CircleXIcon, TriangleAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/oso/page-header';
import { Card } from '@/components/oso/surface';
import { Medallion } from '@/components/oso/list-card';
import { EdgeFunctionError, invokeEdgeFunction } from '@/lib/edge';
import { getRunnerContext } from '@/lib/runner';

export const metadata: Metadata = { title: 'Confirming your payment' };

interface VerifyResult {
  configured: boolean;
  applied?: boolean;
  status?: string;
  gateway_response?: string | null;
}

/**
 * Where Paystack sends the rider back after paying for a plan. The reference is
 * verified server-side through `billing-verify`, which is idempotent with the
 * webhook — so a rider who closes the tab and comes back, or whose webhook
 * arrives first, gets the same answer either way and is never charged twice.
 *
 * A free plan never reaches this page: it is applied at the point of choosing.
 */
export default async function PlanReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string }>;
}) {
  const ctx = await getRunnerContext();
  if (!ctx?.runner) redirect('/login');

  const { reference } = await searchParams;

  let result: VerifyResult | null = null;
  let error: string | null = null;
  if (!reference) {
    error = 'Paystack did not send a payment reference back, so there is nothing to check.';
  } else {
    try {
      result = await invokeEdgeFunction<VerifyResult>('billing-verify', { reference });
    } catch (e) {
      error =
        e instanceof EdgeFunctionError
          ? e.message
          : 'Could not check that payment. Nothing has been taken twice — open your plan to see where you stand.';
    }
  }

  const notConfigured = result?.configured === false;
  const done = result?.applied === true && result.status === 'success';

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Your payment" backHref={'/plan' as Route} backLabel="Plan" />
      <Card className="flex flex-col gap-3">
        <Medallion
          icon={done ? CircleCheckIcon : error || notConfigured ? TriangleAlertIcon : CircleXIcon}
          tone={done ? 'go' : 'stop'}
          className="size-12"
        />
        <p className="text-ink text-[17px] font-semibold">
          {done
            ? 'Paid — your plan is live'
            : notConfigured
              ? 'Card payments are not switched on yet'
              : error
                ? 'Could not check that payment'
                : 'That payment did not go through'}
        </p>
        <p className="text-ink-2 text-[15px] leading-relaxed">
          {done
            ? 'Your new rate applies from your next delivery. Nothing about your wallet, your trips or your grade has changed.'
            : notConfigured
              ? 'This project has no payment key set, so nothing was charged. Your plan is unchanged.'
              : (error ??
                result?.gateway_response ??
                'Nothing was taken. You are still on the plan you were on.')}
        </p>
        <Button asChild variant="outline" size="lg" block>
          <Link href={'/plan' as Route}>Back to your plan</Link>
        </Button>
      </Card>
    </div>
  );
}
