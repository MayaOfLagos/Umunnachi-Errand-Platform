import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { CheckCircle2Icon, CircleXIcon, ShieldAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ahia/display';
import { Card } from '@/components/ahia/surface';
import { SupportChannels } from '@/components/ahia/support-channels';
import { EdgeFunctionError, invokeEdgeFunction } from '@/lib/edge';
import { getSupportLinks } from '@/lib/settings';
import { hasSupportLinks } from '@/lib/support';
import { getVendorContext } from '@/lib/vendor';

export const metadata: Metadata = { title: 'Confirming payment' };

interface VerifyResult {
  configured: boolean;
  applied?: boolean;
  status?: string;
  gateway_response?: string | null;
}

/**
 * Paystack's return URL after a paid-plan checkout (`billing-checkout`'s
 * `callback_url`). Verifies the reference server-side through `billing-verify`
 * (idempotent with the webhook) and shows what happened — there is no
 * `configured: false` special case at checkout time for this page because a free
 * plan never redirects here (applied immediately, see `_lib/actions.ts`).
 */
export default async function BillingReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string }>;
}) {
  const ctx = await getVendorContext();
  if (!ctx?.vendor) redirect('/login');

  const { reference } = await searchParams;

  let result: VerifyResult | null = null;
  let error: string | null = null;
  if (!reference) {
    error = 'No payment reference was given.';
  } else {
    try {
      result = await invokeEdgeFunction<VerifyResult>('billing-verify', { reference });
    } catch (e) {
      error = e instanceof EdgeFunctionError ? e.message : 'Could not verify that payment.';
    }
  }

  const notConfigured = result?.configured === false;
  // Only the not-configured branch asks the owner to reach support, with the reference
  // already typed into the WhatsApp message.
  const support = notConfigured
    ? await getSupportLinks(
        `Hello Errand, this is ${ctx.vendor.displayName}. My plan payment could not be verified. Reference: ${reference}. `,
      )
    : null;
  const success = result?.applied === true && result.status === 'success';

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader
        title="Confirming your payment"
        backHref={'/billing' as Route}
        backLabel="Billing"
      />
      <Card className="flex flex-col items-center gap-4 py-10 text-center">
        {error ? (
          <>
            <span className="rounded-card bg-danger-soft text-danger grid size-12 place-items-center">
              <CircleXIcon className="size-5" />
            </span>
            <div className="max-w-sm">
              <p className="text-[17px] font-semibold">Could not confirm this payment</p>
              <p className="text-body text-text-muted mt-1">{error}</p>
            </div>
          </>
        ) : notConfigured ? (
          <>
            <span className="rounded-card bg-warn-soft text-warn-ink grid size-12 place-items-center">
              <ShieldAlertIcon className="size-5" />
            </span>
            <div className="max-w-sm">
              <p className="text-[17px] font-semibold">Payments aren&apos;t set up yet</p>
              <p className="text-body text-text-muted mt-1">
                Errand hasn&apos;t connected Paystack on this project, so this payment could not be
                verified.{' '}
                {hasSupportLinks(support) ? (
                  <>
                    <SupportChannels support={support} linkClassName="font-semibold underline" />{' '}
                    with your reference: <span className="font-mono">{reference}</span>.
                  </>
                ) : (
                  <>
                    Keep this reference for Errand support:{' '}
                    <span className="font-mono">{reference}</span>.
                  </>
                )}
              </p>
            </div>
          </>
        ) : success ? (
          <>
            <span className="rounded-card bg-good-soft text-good grid size-12 place-items-center">
              <CheckCircle2Icon className="size-5" />
            </span>
            <div className="max-w-sm">
              <p className="text-[17px] font-semibold">Payment confirmed</p>
              <p className="text-body text-text-muted mt-1">Your plan is now active.</p>
            </div>
          </>
        ) : (
          <>
            <span className="rounded-card bg-danger-soft text-danger grid size-12 place-items-center">
              <CircleXIcon className="size-5" />
            </span>
            <div className="max-w-sm">
              <p className="text-[17px] font-semibold">Payment not completed</p>
              <p className="text-body text-text-muted mt-1">
                {result?.gateway_response ??
                  "This payment wasn't successful. No charge was applied."}
              </p>
            </div>
          </>
        )}
        <Button asChild>
          <Link href={'/billing' as Route}>Back to billing</Link>
        </Button>
      </Card>
    </div>
  );
}
