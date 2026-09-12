import { Suspense } from 'react';
import { CalendarDays } from 'lucide-react';
import { ActiveOrderBanner } from '@/components/active-order-banner';
import { CategoryTile } from '@/components/category-tile';
import { DiasporaHero } from '@/components/diaspora-hero';
import { VendorCard } from '@/components/vendor-card';
import { SectionHeader } from '@/components/ui/section-header';
import {
  getCategories,
  getMarketDay,
  getOpenVendors,
  getVendors,
} from '@/lib/catalogue/queries';
import { marketDayOf } from '@/lib/catalogue/presentation';
import { getViewer, greetingFor } from '@/lib/viewer';

export default async function HomePage() {
  const [viewer, categories, vendors, openVendors, marketDay] = await Promise.all([
    getViewer(),
    getCategories(),
    getVendors(),
    getOpenVendors(),
    getMarketDay(),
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
        <h1 className="font-display text-3xl font-bold text-ink">
          {greeting}, {viewer?.firstName ?? 'there'}
        </h1>
        <p className="mt-1 text-ink-muted">What are we running today?</p>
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
            <div className="flex items-start gap-3 rounded-xl2 border border-ink/5 bg-cream-100 px-4 py-3">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
              <p className="text-sm text-ink">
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
              subtitle={
                near.length > 0 ? 'Taking orders right now, nearest first' : undefined
              }
            />
            {near.length === 0 ? (
              <div className="rounded-xl2 bg-white p-10 text-center shadow-soft">
                <p className="font-display text-lg font-bold text-ink">Everywhere is shut</p>
                <p className="mt-1 text-sm text-ink-muted">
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
          <div className="rounded-xl2 bg-white p-5 shadow-soft">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Umunnachi, today
            </p>
            <p className="mt-2 font-display text-lg font-bold text-ink">
              {vendors.filter((v) => v.isOpen).length} of {vendors.length} stalls open
            </p>
            <p className="mt-1 text-sm text-ink-muted">
              {vendors.reduce((n, v) => n + v.itemsCount, 0)} things you can order right now
              {marketDay ? ` · ${marketDay} day` : ''}.
            </p>
          </div>

          <div className="rounded-xl2 border border-ink/5 bg-cream-100 p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Support
            </p>
            <p className="mt-2 text-sm text-ink">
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
