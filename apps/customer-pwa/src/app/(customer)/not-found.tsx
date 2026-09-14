import Link from 'next/link';
import { MapPinOff } from 'lucide-react';

/**
 * Anything in the customer app that calls `notFound()`.
 *
 * There was no `not-found.tsx` anywhere under `app/`, so every one of those
 * calls fell through to Next's own page — "404 · This page could not be found",
 * black on cream, outside the shell, with no way back. Two of them are reachable
 * by a customer holding a real link:
 *
 *   * `/vendor/<id>` for a stall whose status is now `suspended` or
 *     `pending_review`. `vendors_public_read` shows customers only `open` and
 *     `closed` stalls, so a link somebody shared on WhatsApp last week stops
 *     resolving the moment ops suspend that stall — and a stall link is the
 *     single most shared URL this app has.
 *   * `/category/<slug>` for a slug that is not a vendor category, or one ops
 *     have switched off.
 *
 * So it is written for the first case and true for the second: it does not
 * guess which stall, it does not say "vendor", and it offers the two things a
 * customer who wanted something from a shop can actually do next.
 */
export default function CustomerNotFound() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-16 text-center md:px-8">
      <div className="bg-cream-100 text-ink-faint mx-auto grid h-20 w-20 place-items-center rounded-3xl">
        <MapPinOff className="h-9 w-9" strokeWidth={1.5} />
      </div>
      <h1 className="font-display text-display-xl text-ink mt-4 font-bold">This one is not here</h1>
      <p className="text-body text-ink-muted mx-auto mt-2 max-w-sm">
        The link may be old, or the stall behind it has stopped trading on Errand. Nothing was wrong
        with your tap.
      </p>
      <div className="mt-7 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        <Link
          href="/"
          className="text-body shadow-glow inline-flex h-11 w-full items-center justify-center rounded-xl bg-orange-500 px-5 font-semibold text-white transition active:scale-[0.98] sm:w-auto"
        >
          Back to the shop
        </Link>
        <Link
          href="/errand/new"
          className="text-body border-ink/10 text-ink-soft inline-flex h-11 w-full items-center justify-center rounded-xl border bg-white px-5 font-semibold transition active:scale-[0.98] sm:w-auto"
        >
          Send a runner
        </Link>
      </div>
    </div>
  );
}
