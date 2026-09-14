import Link from 'next/link';
import type { Route } from 'next';
import { X } from 'lucide-react';
import { VendorCard } from '@/components/vendor-card';
import {
  getCategories,
  getMarketDay,
  getVendors,
  searchCatalogue,
} from '@/lib/catalogue/queries';
import type { CatalogueVendor } from '@/lib/catalogue/types';
import { marketDayOf } from '@/lib/catalogue/presentation';
import { SearchField } from './_components/search-field';
import { ItemResult } from './_components/item-result';
import { cn } from '@/lib/cn';

type Filter = string;

function applyFilter(vendors: CatalogueVendor[], filter: Filter): CatalogueVendor[] {
  if (filter === 'open') return vendors.filter((v) => v.isOpen);
  if (filter === 'rating') return [...vendors].sort((a, b) => b.rating - a.rating);
  if (filter === 'all') return vendors;
  return vendors.filter((v) => v.category === filter);
}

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

  const href = (nextFilter: string) => {
    const query = new URLSearchParams();
    if (term) query.set('q', term);
    if (market) query.set('market', market);
    if (nextFilter !== 'all') query.set('filter', nextFilter);
    const qs = query.toString();
    return (qs ? `/search?${qs}` : '/search') as Route;
  };

  const clearMarket = (() => {
    const query = new URLSearchParams();
    if (term) query.set('q', term);
    if (filter !== 'all') query.set('filter', filter);
    const qs = query.toString();
    return (qs ? `/search?${qs}` : '/search') as Route;
  })();

  const total = vendors.length + items.length;

  return (
    <div className="mx-auto max-w-4xl px-5 pt-4 md:px-8 md:pt-8">
      <h1 className="mb-4 hidden font-display text-3xl font-bold text-ink md:block">Search</h1>

      <SearchField initialTerm={term} />

      <div className="scroll-x -mx-5 mt-4 flex gap-2 px-5 pb-1 md:mx-0 md:px-0">
        {market && (
          <Link
            href={clearMarket}
            scroll={false}
            aria-label={`Stop filtering by ${market}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-orange-100 bg-orange-50 px-3.5 py-2 text-sm font-semibold text-ink"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
            {market}
            <X className="h-3.5 w-3.5 text-ink-muted" strokeWidth={2.5} />
          </Link>
        )}
        {chips.map((c) => (
          <Link
            key={c.id}
            href={href(c.id)}
            scroll={false}
            className={cn(
              'shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition',
              filter === c.id
                ? 'bg-ink text-white'
                : 'bg-white text-ink shadow-soft hover:bg-cream-100',
            )}
          >
            {c.label}
          </Link>
        ))}
      </div>

      <p className="mt-6 text-sm text-ink-muted">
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
        <div className="mt-16 rounded-xl2 bg-white p-10 text-center shadow-soft">
          <p className="font-display text-lg font-bold text-ink">Nothing matched</p>
          <p className="mt-1 text-sm text-ink-muted">
            Try a different word, or clear the filters. If nobody sells it, send a runner and say
            what you need.
          </p>
          <Link
            href="/errand/new"
            className="mt-5 inline-flex rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-ink-soft"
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
              <h2 className="mb-3 font-display text-lg font-bold text-ink">
                Items matching “{term}”
              </h2>
              <div className="space-y-3">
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
