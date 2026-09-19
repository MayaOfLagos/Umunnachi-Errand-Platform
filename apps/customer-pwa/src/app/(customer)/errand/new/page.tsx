import type { Metadata } from 'next';
import Link from 'next/link';
import type { Route } from 'next';
import { ChevronLeft, Send } from 'lucide-react';
import { createServerClient, requireUser } from '@errand/api-client/server';
import { IconTile } from '@/components/ui/icon-tile';
import {
  callErrandOptions,
  callPaymentConfig,
  callVillages,
  ERRAND_FALLBACK,
  PAYMENT_FALLBACK,
} from '@/lib/errand';
import { ErrandForm } from './errand-form';

export const metadata: Metadata = {
  title: 'Send a runner · Errand',
  description: 'Send a runner for anything — describe it, set a budget, and they bring it.',
};

export default async function ErrandPage() {
  await requireUser('/login');

  const supabase = await createServerClient();

  // Each of these degrades on its own rather than taking the page down with it.
  // Every price the customer sees comes from `customer_price_cart`, and the
  // server refuses anything out of bounds in its own words, so an unreadable
  // aggregate costs the form its up-front hints and nothing else.
  //
  // The villages are the exception, and the reason for the second call: an
  // errand's fee is measured from a market to a point, and a customer who will
  // not grant location permission has no point without a village to fall back
  // to. `customer_villages()` is Nneka's and came with `20260912000003`, so it
  // is there whenever the options aggregate is not.
  const [options, payment] = await Promise.all([
    callErrandOptions(supabase).then((o) => o ?? ERRAND_FALLBACK),
    callPaymentConfig(supabase).then((p) => p ?? PAYMENT_FALLBACK),
  ]);

  const villages = options.villages.length ? options.villages : await callVillages(supabase);

  return (
    // The bottom padding clears the nav, the raised errand action, and the
    // form's own pinned "Place errand" button above them.
    <div className="mx-auto max-w-3xl px-5 pb-44 pt-4 md:px-8 md:pb-12 md:pt-8">
      <div className="mb-6 flex items-center gap-3">
        <Link
          href={'/' as Route}
          aria-label="Back"
          className="border-ink/5 text-ink grid h-11 w-11 shrink-0 place-items-center rounded-full border bg-white transition active:scale-95 md:hidden"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={2.5} />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {/* Orange, like the errand card and the nav's centre action that
                lead here — one identity for the app's verb, not purple on
                this screen and orange on the last. */}
            <IconTile icon={Send} size="sm" tint="bg-orange-50" iconClass="text-orange-600" />
            <p className="eyebrow text-ink-muted truncate">Send a runner</p>
          </div>
          <h1 className="font-display text-display-xl text-ink md:text-display-xl-lg mt-1 font-bold">
            What do you need?
          </h1>
        </div>
      </div>

      {options.enabled ? (
        <ErrandForm options={{ ...options, villages }} payment={payment} />
      ) : (
        <div className="border-ink/5 rounded-2xl border bg-white p-6">
          <h2 className="font-display text-display-md text-ink font-bold">
            Custom errands are paused
          </h2>
          <p className="text-body-sm text-ink-muted mt-2">
            Sending a runner is switched off at the moment. Everything else on Errand is still
            running — browse a stall and order from them instead.
          </p>
          <Link
            href={'/' as Route}
            className="text-body shadow-glow mt-4 inline-flex h-[52px] items-center rounded-2xl bg-orange-500 px-5 font-semibold text-white"
          >
            Back to home
          </Link>
        </div>
      )}
    </div>
  );
}
