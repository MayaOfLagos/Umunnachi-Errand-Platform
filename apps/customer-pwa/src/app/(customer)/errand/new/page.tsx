import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronLeft, Send } from 'lucide-react';
import { createServerClient, requireUser } from '@errand/api-client/server';
import {
  callErrandOptions,
  callPaymentConfig,
  callVillages,
  ERRAND_FALLBACK,
  PAYMENT_FALLBACK,
} from '@/lib/errand';
import { ErrandForm } from './errand-form';

export const metadata: Metadata = {
  title: 'Zipu m · Custom errand',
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
    <div className="mx-auto max-w-3xl px-5 pb-32 pt-4 md:px-8 md:pt-8">
      <div className="mb-6 flex items-center gap-3">
        <Link
          href="/"
          className="text-ink shadow-soft grid h-10 w-10 place-items-center rounded-full bg-white md:hidden"
          aria-label="Back"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="from-diaspora-from to-diaspora-to shadow-soft grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white">
              <Send className="h-4 w-4" />
            </span>
            <p className="text-ink-muted truncate text-xs font-semibold uppercase tracking-wider">
              Zipu m · Custom errand
            </p>
          </div>
          <h1 className="font-display text-ink mt-1 text-2xl font-bold md:text-3xl">
            What do you need?
          </h1>
        </div>
      </div>

      {options.enabled ? (
        <ErrandForm options={{ ...options, villages }} payment={payment} />
      ) : (
        <div className="rounded-xl2 shadow-soft bg-white p-6">
          <h2 className="font-display text-ink text-lg font-bold">Zipu m is paused</h2>
          <p className="text-ink-muted mt-2 text-sm">
            Custom errands are switched off at the moment. Everything else on Errand is still
            running — browse a vendor and order from them instead.
          </p>
          <Link
            href="/"
            className="shadow-glow mt-4 inline-flex h-12 items-center rounded-xl bg-orange-500 px-5 text-[15px] font-semibold text-white"
          >
            Back to home
          </Link>
        </div>
      )}
    </div>
  );
}
