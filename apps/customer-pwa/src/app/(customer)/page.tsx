import { Suspense } from 'react';
import { ActiveOrderBanner } from '@/components/active-order-banner';
import { CategoryTile } from '@/components/category-tile';
import { DiasporaHero } from '@/components/diaspora-hero';
import { VendorCard } from '@/components/vendor-card';
import { SectionHeader } from '@/components/ui/section-header';
import { categories } from '@/data/categories';
import { featuredVendors, vendors } from '@/data/vendors';
import { user } from '@/data/user';

export default function HomePage() {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="mx-auto max-w-7xl">
      {/* Desktop-only greeting */}
      <div className="hidden px-8 pt-8 md:block">
        <h1 className="font-display text-3xl font-bold text-ink">
          {greeting}, {user.name.split(' ')[0]} 👋
        </h1>
        <p className="mt-1 text-ink-muted">What are we running today?</p>
      </div>

      <div className="grid gap-6 px-5 pt-4 md:grid-cols-3 md:gap-8 md:px-8 md:pt-8">
        <div className="min-w-0 space-y-6 md:col-span-2 md:space-y-8">
          {/* Reads the customer's live order through RLS, so it is per-request
              rather than static. The boundary keeps the rest of the home
              screen from waiting on it. -- Somto */}
          <Suspense fallback={null}>
            <ActiveOrderBanner />
          </Suspense>

          <DiasporaHero />

          <section>
            <SectionHeader
              title="What can we run for you?"
              subtitle="Tap a category to start ordering"
              action={{ label: 'See all', href: '/search' }}
            />
            <div className="grid grid-cols-3 gap-3 md:grid-cols-6 md:gap-4">
              {categories.map((c) => (
                <CategoryTile key={c.slug} category={c} />
              ))}
            </div>
          </section>

          <section>
            <SectionHeader
              title="Featured vendors"
              subtitle="Top-rated near Ozzuh"
              action={{ label: 'See all', href: '/search' }}
            />
            <div className="scroll-x -mx-5 flex gap-4 px-5 pb-2 md:hidden">
              {featuredVendors.map((v) => (
                <VendorCard key={v.id} vendor={v} compact />
              ))}
            </div>
            <div className="hidden gap-4 md:grid md:grid-cols-2 lg:grid-cols-3">
              {featuredVendors.map((v) => (
                <VendorCard key={v.id} vendor={v} />
              ))}
            </div>
          </section>

          <section>
            <SectionHeader title="Fresh finds" subtitle="Newly on Errand" />
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {vendors.slice(0, 6).map((v) => (
                <VendorCard key={v.id} vendor={v} />
              ))}
            </div>
          </section>
        </div>

        {/* Right rail — desktop only */}
        <aside className="hidden space-y-6 md:block">
          <div className="rounded-xl2 bg-gradient-to-br from-orange-500 to-orange-600 p-5 text-white shadow-glow">
            <p className="text-xs font-semibold uppercase tracking-wide text-orange-100">
              Wallet balance
            </p>
            <p className="mt-1 font-display text-3xl font-bold">₦8,450</p>
            <p className="mt-1 text-xs text-orange-100">18 errands this month</p>
            <div className="mt-4 flex gap-2">
              <a
                href="/wallet"
                className="flex-1 rounded-xl bg-white/15 py-2 text-center text-sm font-semibold backdrop-blur transition hover:bg-white/25"
              >
                Top up
              </a>
              <a
                href="/wallet"
                className="flex-1 rounded-xl bg-white py-2 text-center text-sm font-semibold text-orange-600 transition hover:bg-cream"
              >
                Withdraw
              </a>
            </div>
          </div>

          <div className="rounded-xl2 bg-white p-5 shadow-soft">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Invite & earn
            </p>
            <p className="mt-2 font-display text-lg font-bold text-ink">
              Get ₦500 for every friend
            </p>
            <p className="mt-1 text-sm text-ink-muted">
              Share your code —{' '}
              <span className="font-mono font-bold text-orange-500">
                {user.referralCode}
              </span>
            </p>
            <a
              href="/profile"
              className="mt-4 inline-flex items-center rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-ink-soft"
            >
              Share via WhatsApp
            </a>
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
