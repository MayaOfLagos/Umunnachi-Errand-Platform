import type { Metadata } from 'next';
import Link from 'next/link';
import type { Route } from 'next';
import { VendorCard } from '@/components/vendor-card';
import { getCategories, getMarketDay, getVendors, searchCatalogue } from '@/lib/catalogue/queries';
import type { CatalogueVendor } from '@/lib/catalogue/types';
import { MARKET_DAYS, marketDayOf } from '@/lib/catalogue/presentation';
import { SearchField } from './_components/search-field';
import { ItemResult } from './_components/item-result';
import { cn } from '@/lib/cn';

export const metadata: Metadata = { title: 'Search · Errand' };

type Filter = string;

function applyFilter(vendors: CatalogueVendor[], filter: Filter): CatalogueVendor[] {
  if (filter === 'open') return vendors.filter((v) => v.isOpen);
  if (filter === 'rating') return [...vendors].sort((a, b) => b.rating - a.rating);
  if (filter === 'all') return vendors;
  return vendors.filter((v) => v.category === filter);
}

const chipClass = (on: boolean) =>
  cn(
    'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-body-sm font-semibold transition active:scale-95',
    on ? 'border-ink bg-ink text-white' : 'border-ink/10 bg-white text-ink-soft',
  );

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; market?: string }>;
}) {
  const { q = '', filter = 'all', market = '' } = await searchParams;
  const term = q.trim();

  const [categories, marketDay, all, found] = await Promise.all([
    getCategories(),
    getMarketDay(),
    getVendors(),
    term ? searchCatalogue(term) : Promise.resolve(null),
  ]);

  const chips = [
    { id: 'all', label: 'All' },
    ...categories.filter((c) => c.slug !== 'errand').map((c) => ({ id: c.slug, label: c.title })),
    { id: 'open', label: 'Open now' },
    { id: 'rating', label: 'Top rated' },
  ];

  // `market` is an Igbo market day from the home screen's strip: only the
  // stalls whose market trades on that day.
  const pool = found ? found.vendors : all;
  const byDay = market ? pool.filter((v) => marketDayOf(v.marketName) === market) : pool;
  const vendors = applyFilter(byDay, filter);
  const items = found ? found.items.filter((i) => vendors.some((v) => v.id === i.vendorId)) : [];

  /** Every chip is a link back to this page with one parameter swapped. */
  const href = (next: { filter?: string; market?: string }) => {
    const nextFilter = next.filter ?? filter;
    const nextMarket = next.market ?? market;
    const query = new URLSearchParams();
    if (term) query.set('q', term);
    if (nextMarket) query.set('market', nextMarket);
    if (nextFilter !== 'all') query.set('filter', nextFilter);
    const qs = query.toString();
    return (qs ? `/search?${qs}` : '/search') as Route;
  };

  const total = vendors.length + items.length;

  return (
    <div className="safe-top mx-auto max-w-4xl px-5 pt-4 md:px-8 md:pt-8">
      <h1 className="font-display text-display-xl-lg text-ink mb-4 hidden font-bold md:block">
        Search
      </h1>

      <SearchField initialTerm={term} />

      <div className="scroll-x -mx-5 mt-4 flex gap-2 px-5 pb-1 md:mx-0 md:px-0">
        {chips.map((c) => (
          <Link
            key={c.id}
            href={href({ filter: c.id })}
            scroll={false}
            aria-current={filter === c.id ? 'true' : undefined}
            className={chipClass(filter === c.id)}
          >
            {c.label}
          </Link>
        ))}
      </div>

      {/* The four-day market week, as on home. Tapping the one that is already
          on clears it, so the row is its own "off" switch. */}
      <p className="eyebrow text-ink-muted mt-4">
        {marketDay ? (
          <>
            Market day · today is <span className="text-ink">{marketDay}</span>
          </>
        ) : (
          'Market day'
        )}
      </p>
      <div className="scroll-x -mx-5 mt-2 flex gap-2 px-5 pb-1 md:mx-0 md:px-0">
        {MARKET_DAYS.map((day) => {
          const on = market === day;
          const today = day === marketDay;
          return (
            <Link
              key={day}
              href={href({ market: on ? '' : day })}
              scroll={false}
              aria-current={on ? 'true' : undefined}
              className={cn(
                chipClass(on),
                !on && today && 'text-ink border-orange-100 bg-orange-50',
              )}
            >
              {today && (
                <span
                  className={cn('h-1.5 w-1.5 rounded-full', on ? 'bg-white' : 'bg-orange-500')}
                />
              )}
              {day}
            </Link>
          );
        })}
      </div>

      <p className="text-body-sm text-ink-muted mt-6 tabular-nums">
        {term ? (
          <>
            {total} {total === 1 ? 'result' : 'results'} for “{term}”
          </>
        ) : (
          <>
            {vendors.length} {vendors.length === 1 ? 'stall' : 'stalls'}{' '}
            {market ? `trading on ${market}` : 'in Umunnachi'}
          </>
        )}
      </p>

      {total === 0 ? (
        <div className="rounded-xl2 border-ink/5 mt-8 border bg-white p-10 text-center">
          <p className="font-display text-display-md text-ink font-bold">Nothing matched</p>
          <p className="text-body-sm text-ink-muted mx-auto mt-1.5 max-w-xs">
            Try a different word, or clear the filters. If nobody sells it, send a runner and say
            what you need.
          </p>
          <Link
            href="/errand/new"
            className="text-body shadow-glow mt-5 inline-flex h-11 items-center rounded-xl bg-orange-500 px-5 font-semibold text-white transition active:scale-[0.98]"
          >
            Send a runner
          </Link>
        </div>
      ) : (
        <>
          {vendors.length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {vendors.map((v) => (
                <VendorCard key={v.id} vendor={v} marketDay={marketDay} />
              ))}
            </div>
          )}

          {items.length > 0 && (
            <section className="mt-8 pb-6">
              <h2 className="font-display text-display-lg text-ink mb-3 font-bold">
                Items matching “{term}”
              </h2>
              <div className="space-y-2.5">
                {items.map((i) => (
                  <ItemResult key={`${i.kind}-${i.id}`} item={i} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
