import { Suspense } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { CalendarDays, Wallet } from 'lucide-react';
import { ActiveOrderBanner } from '@/components/active-order-banner';
import { CategoryTile } from '@/components/category-tile';
import { DiasporaHero } from '@/components/diaspora-hero';
import { VendorCard } from '@/components/vendor-card';
import { SectionHeader } from '@/components/ui/section-header';
import { getCategories, getMarketDay, getOpenVendors, getVendors } from '@/lib/catalogue/queries';
import { marketDayOf } from '@/lib/catalogue/presentation';
import { getViewer, greetingFor } from '@/lib/viewer';
import { getPaymentConfig } from '@/lib/payments';
import { formatNaira } from '@/lib/format';

export default async function HomePage() {
  const [viewer, categories, vendors, openVendors, marketDay, payments] = await Promise.all([
    getViewer(),
    getCategories(),
    getVendors(),
    getOpenVendors(),
    getMarketDay(),
    getPaymentConfig(),
  ]);

  const greeting = greetingFor();
  const featured = vendors.filter((v) => v.isFeatured && v.isOpen);
  const near = openVendors.slice(0, 6);
  const marketsToday = [
    ...new Set(
      vendors
        .filter((v) => marketDayOf(v.marketName) === marketDay)
        .map((v) => v.marketName as string),
    ),
  ];

  return (
    <div className="mx-auto max-w-7xl">
      {/* Desktop-only greeting */}
      <div className="hidden px-8 pt-8 md:block">
        <h1 className="font-display text-ink text-3xl font-bold">
          {greeting}, {viewer?.firstName ?? 'there'}
        </h1>
        <p className="text-ink-muted mt-1">What are we running today?</p>
      </div>

      <div className="grid gap-6 px-5 pt-4 md:grid-cols-3 md:gap-8 md:px-8 md:pt-8">
        <div className="min-w-0 space-y-6 md:col-span-2 md:space-y-8">
          {/* Reads the customer's live order through RLS, so it is per-request
              rather than static; the boundary keeps the rest of the home
              screen from waiting on it. -- Somto */}
          <Suspense fallback={null}>
            <ActiveOrderBanner />
          </Suspense>

          {marketDay && (
            <div className="rounded-xl2 border-ink/5 bg-cream-100 flex items-start gap-3 border px-4 py-3">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
              <p className="text-ink text-sm">
                Today is <strong className="font-bold">{marketDay}</strong>
                {marketsToday.length > 0 ? (
                  <>
                    {' '}
                    — {marketsToday.join(' and ')} {marketsToday.length === 1 ? 'is' : 'are'} on
                    today.
                  </>
                ) : (
                  <> in the four-day market week.</>
                )}
              </p>
            </div>
          )}

          <DiasporaHero />

          <section>
            <SectionHeader
              title="What can we run for you?"
              subtitle="Tap a category to start ordering"
              action={{ label: 'See all', href: '/search' }}
            />
            <div className="grid grid-cols-3 gap-3 md:grid-cols-5 md:gap-4">
              {categories.map((c) => (
                <CategoryTile key={c.slug} category={c} />
              ))}
            </div>
          </section>

          {featured.length > 0 && (
            <section>
              <SectionHeader
                title="Featured vendors"
                subtitle={
                  viewer?.villageName ? `Top-rated near ${viewer.villageName}` : 'Top-rated stalls'
                }
                action={{ label: 'See all', href: '/search' }}
              />
              <div className="scroll-x -mx-5 flex gap-4 px-5 pb-2 md:hidden">
                {featured.map((v) => (
                  <VendorCard key={v.id} vendor={v} marketDay={marketDay} compact />
                ))}
              </div>
              <div className="hidden gap-4 md:grid md:grid-cols-2 lg:grid-cols-3">
                {featured.map((v) => (
                  <VendorCard key={v.id} vendor={v} marketDay={marketDay} />
                ))}
              </div>
            </section>
          )}

          <section>
            <SectionHeader
              title="Open near you"
              subtitle={near.length > 0 ? 'Taking orders right now, nearest first' : undefined}
            />
            {near.length === 0 ? (
              <div className="rounded-xl2 shadow-soft bg-white p-10 text-center">
                <p className="font-display text-ink text-lg font-bold">Everywhere is shut</p>
                <p className="text-ink-muted mt-1 text-sm">
                  No stall is taking orders at the moment. Try again shortly, or send a runner
                  yourself.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {near.map((v) => (
                  <VendorCard key={v.id} vendor={v} marketDay={marketDay} />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right rail — desktop only */}
        <aside className="hidden space-y-6 md:block">
          {/* The wallet card Chinaza took out, back against the real balance.
              It read a hardcoded ₦8,450 before, and a number that looks like
              money and is not money is worse than no number (05-REQUESTS.md).
              This one is the caller's own `wallets` row, read under RLS. */}
          {payments.walletEnabled && (
            <div className="rounded-xl2 from-ink to-ink-soft shadow-float bg-gradient-to-br p-5 text-white">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-white/60">
                    Errand balance
                  </p>
                  <p className="font-display mt-1.5 text-2xl font-bold">
                    {formatNaira(payments.walletBalanceKobo)}
                  </p>
                </div>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 backdrop-blur">
                  <Wallet className="h-4 w-4" />
                </span>
              </div>
              <Link
                href={'/wallet' as Route}
                className="mt-4 inline-flex text-sm font-semibold text-orange-300 hover:text-orange-200"
              >
                {payments.walletBalanceKobo > 0 ? 'Open your wallet →' : 'Add money →'}
              </Link>
            </div>
          )}

          <div className="rounded-xl2 shadow-soft bg-white p-5">
            <p className="text-ink-muted text-xs font-semibold uppercase tracking-wide">
              Umunnachi, today
            </p>
            <p className="font-display text-ink mt-2 text-lg font-bold">
              {vendors.filter((v) => v.isOpen).length} of {vendors.length} stalls open
            </p>
            <p className="text-ink-muted mt-1 text-sm">
              {vendors.reduce((n, v) => n + v.itemsCount, 0)} things you can order right now
              {marketDay ? ` · ${marketDay} day` : ''}.
            </p>
          </div>

          <div className="rounded-xl2 border-ink/5 bg-cream-100 border p-5">
            <p className="text-ink-muted text-xs font-semibold uppercase tracking-wide">Support</p>
            <p className="text-ink mt-2 text-sm">
              Anything went wrong with an order? Our ops team responds in under 5 minutes.
            </p>
            <a
              href="/support"
              className="mt-3 inline-flex text-sm font-semibold text-orange-500 hover:text-orange-600"
            >
              Chat with support →
            </a>
          </div>
        </aside>
      </div>
    </div>
  );
}
