import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { Wallet } from 'lucide-react';
import { ActiveOrderBanner } from '@/components/active-order-banner';
import { CategoryTile } from '@/components/category-tile';
import { ClosedStalls } from '@/components/closed-stalls';
import { DiasporaStrip } from '@/components/diaspora-strip';
import { ErrandCard } from '@/components/errand-card';
import { MarketStrip } from '@/components/market-strip';
import { VendorCard } from '@/components/vendor-card';
import { SectionHeader } from '@/components/ui/section-header';
import {
  featureOn,
  getCategories,
  getMarketDay,
  getOpenVendors,
  getPublicSettings,
  getVendors,
} from '@/lib/catalogue/queries';
import { rankStalls } from '@/lib/catalogue/ranking';
import { getViewer, greetingFor } from '@/lib/viewer';
import { getPaymentConfig } from '@/lib/payments';
import { formatNaira } from '@/lib/format';

/**
 * Home. In order: the order in flight, the one loud thing, the ways in, the
 * market week, the stalls, diaspora. See docs/customer-build/01-DESIGN.md.
 *
 * One list of stalls, not two. "Featured" used to be its own row above "Open
 * near you", and every featured stall was also in the second list; now the
 * open stalls are one grid, nearest band first with featured stalls first only
 * inside their band, and the closed ones fold away under a single line.
 */
export const metadata: Metadata = {
  title: 'Errand · Umunnachi',
  description: 'Food, groceries, pharmacy and custom errands, delivered around Umunnachi.',
};

const HOME_STALLS = 6;

export default async function HomePage() {
  const [viewer, categories, vendors, openVendors, marketDay, payments, settings] =
    await Promise.all([
      getViewer(),
      getCategories(),
      getVendors(),
      getOpenVendors(),
      getMarketDay(),
      getPaymentConfig(),
      getPublicSettings(),
    ]);

  const greeting = greetingFor();
  const shopCategories = categories.filter((c) => c.slug !== 'errand');
  // Nearest distance band first; featured only breaks a tie inside a band, so a
  // featured stall never sits above a nearer one (ADR-004, `lib/catalogue/ranking.ts`).
  const open = rankStalls(openVendors);
  // Six on home — three rows at two columns. Nine open stalls is five rows,
  // and the rest are one tap away with their count on the button.
  const shown = open.slice(0, HOME_STALLS);
  const closed = vendors.filter((v) => !v.isOpen);
  // `features.diaspora_mode` finally decides whether diaspora mode is offered
  // (defect 5); `support.response_time_text` is the promise in the admin's own
  // words, and cleared it is not made at all.
  const diasporaOn = featureOn(settings, 'features.diaspora_mode');
  const responseText =
    typeof settings['support.response_time_text'] === 'string' &&
    settings['support.response_time_text'].trim() !== ''
      ? (settings['support.response_time_text'] as string).trim()
      : null;

  return (
    <div className="mx-auto max-w-7xl">
      {/* Desktop-only greeting; on mobile the header carries it. */}
      <div className="hidden px-8 pt-8 md:block">
        <h1 className="font-display text-display-xl-lg text-ink font-bold">
          {greeting}, {viewer?.firstName ?? 'there'}
        </h1>
        <p className="text-body text-ink-muted mt-1">What are we running today?</p>
      </div>

      <div className="grid gap-7 px-5 pt-3 md:gap-8 md:px-8 md:pt-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-7 lg:col-span-2">
          {/* Reads the customer's live order through RLS, so it is per-request
              rather than static; the boundary keeps the rest of the home
              screen from waiting on it. */}
          <Suspense fallback={null}>
            <ActiveOrderBanner />
          </Suspense>

          <div className="motion-safe:animate-rise">
            <ErrandCard />
          </div>

          <section
            aria-label="Categories"
            className="motion-safe:animate-rise [animation-delay:40ms]"
          >
            <div className="grid grid-cols-4 gap-2.5">
              {shopCategories.map((c) => (
                <CategoryTile key={c.slug} category={c} />
              ))}
            </div>
          </section>

          <div className="motion-safe:animate-rise [animation-delay:80ms]">
            <MarketStrip today={marketDay} />
          </div>

          <section className="motion-safe:animate-rise [animation-delay:120ms]">
            <SectionHeader
              title="Open now"
              subtitle={open.length > 0 ? 'Taking orders, nearest first' : undefined}
              action={{
                label: open.length > shown.length ? `See all ${open.length}` : 'See all',
                href: '/search',
              }}
            />
            {open.length === 0 ? (
              <div className="border-ink/5 rounded-2xl border bg-white p-8 text-center">
                <p className="font-display text-display-md text-ink font-bold">
                  Everywhere is shut
                </p>
                <p className="text-body-sm text-ink-muted mt-1">
                  No stall is taking orders at the moment. Try again shortly, or send a runner.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {shown.map((v) => (
                  <VendorCard key={v.id} vendor={v} marketDay={marketDay} />
                ))}
              </div>
            )}
            <ClosedStalls vendors={closed} marketDay={marketDay} />
          </section>

          {diasporaOn && (
            <div className="motion-safe:animate-rise [animation-delay:160ms]">
              <DiasporaStrip />
            </div>
          )}
        </div>

        {/* Right rail. It becomes a *column* from `lg`, not from `md`: at 768
            the sidebar already takes 256px, so a third column left each stall
            card 88px — names cut mid-letter, rating pills clipped, and the
            rail's own cards reading "ERRAND BALANC". Between 768 and 1023 the
            same three cards stack under the content at full width instead, so
            nothing is lost and nothing is 88px wide. */}
        <aside className="hidden space-y-5 md:block">
          {/* The caller's own `wallets` row, read under RLS — never a fixture. */}
          {payments.walletEnabled && (
            <div className="rounded-xl2 border-ink/5 border bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="eyebrow text-ink-muted">Errand balance</p>
                  <p className="font-display text-display-lg text-ink mt-1.5 font-bold tabular-nums">
                    {formatNaira(payments.walletBalanceKobo)}
                  </p>
                </div>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-600">
                  <Wallet className="h-4 w-4" />
                </span>
              </div>
              <Link
                href={'/wallet' as Route}
                className="text-body-sm mt-4 inline-flex font-semibold text-orange-600 hover:text-orange-700"
              >
                {payments.walletBalanceKobo > 0 ? 'Open your wallet →' : 'Add money →'}
              </Link>
            </div>
          )}

          <div className="rounded-xl2 border-ink/5 border bg-white p-5">
            <p className="eyebrow text-ink-muted">Umunnachi, today</p>
            <p className="font-display text-display-md text-ink mt-2 font-bold">
              {open.length} of {vendors.length} stalls open
            </p>
            <p className="text-body-sm text-ink-muted mt-1">
              {vendors.reduce((n, v) => n + v.itemsCount, 0)} things you can order right now
              {marketDay ? ` · ${marketDay} day` : ''}.
            </p>
          </div>

          <div className="rounded-xl2 bg-cream-100 p-5">
            <p className="eyebrow text-ink-muted">Support</p>
            <p className="text-body-sm text-ink mt-2">
              Anything went wrong with an order?{responseText ? ` ${responseText}` : ''}
            </p>
            <Link
              href={'/support' as Route}
              className="text-body-sm mt-3 inline-flex font-semibold text-orange-600 hover:text-orange-700"
            >
              Chat with support →
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
