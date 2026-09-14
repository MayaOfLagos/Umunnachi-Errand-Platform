import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { VendorCard } from '@/components/vendor-card';
import { IconTile } from '@/components/ui/icon-tile';
import { SectionHeader } from '@/components/ui/section-header';
import { CATEGORY_META, isMarketDayToday, type CategorySlug } from '@/lib/catalogue/presentation';
import { getCategories, getMarketDay, getVendorsByCategory } from '@/lib/catalogue/queries';
import { getViewer } from '@/lib/viewer';
import type { CatalogueVendor, VendorCategory } from '@/lib/catalogue/types';
import { cn } from '@/lib/cn';

function isVendorCategory(slug: string): slug is VendorCategory {
  return slug === 'food' || slug === 'groceries' || slug === 'pharmacy' || slug === 'other';
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (!isVendorCategory(slug)) return { title: 'Not found · Errand' };
  const meta = CATEGORY_META[slug];
  return { title: `${meta.title} · Errand`, description: meta.tagline };
}

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4';

/** "Eke Umunnachi" when every stall trading today is at one market, else the day. */
function marketLabel(vendors: CatalogueVendor[], day: string): string {
  const names = [...new Set(vendors.map((v) => v.marketName).filter(Boolean))];
  return names.length === 1 ? (names[0] as string) : `${day} market`;
}

export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isVendorCategory(slug)) notFound();

  // A category ops have switched off, or one with no stall behind it, is not a
  // page — `getCategories` is the same list the home tiles come from.
  const categories = await getCategories();
  const category = categories.find((c) => c.slug === (slug as CategorySlug));
  if (!category) notFound();

  const [vendors, marketDay, viewer] = await Promise.all([
    getVendorsByCategory(slug),
    getMarketDay(),
    getViewer(),
  ]);

  const meta = CATEGORY_META[slug];
  const open = vendors.filter((v) => v.isOpen);
  const closed = vendors.filter((v) => !v.isOpen);

  // On a market day the stalls whose market is on today lead. Nothing else
  // reorders the list: `getVendorsByCategory` is already nearest-first.
  const onToday = marketDay ? open.filter((v) => isMarketDayToday(v.marketName, marketDay)) : [];
  const alsoOpen = onToday.length > 0 ? open.filter((v) => !onToday.includes(v)) : open;

  return (
    <div>
      {/* A soft band on the category's own tint rather than a full-bleed
          gradient with white type: the tint is the same one the stall cards
          below carry, so the page reads as one colour instead of two. */}
      <section className={cn('safe-top border-ink/5 border-b px-5 pb-6 pt-3 md:px-8', meta.accent)}>
        <Link
          href="/"
          className="border-ink/10 text-body-sm text-ink-soft inline-flex h-10 items-center gap-1 rounded-full border bg-white pl-2 pr-3.5 font-semibold transition active:scale-95 md:hidden"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={2.5} />
          Home
        </Link>

        <div className="mt-4 max-w-2xl md:mt-0">
          <IconTile
            icon={meta.icon}
            size="lg"
            tint="bg-white"
            iconClass={meta.ink}
            strokeWidth={1.75}
            className="border-ink/5 border"
          />
          <h1 className="font-display text-display-xl text-ink md:text-display-xl-lg mt-3.5 font-bold">
            {category.title}
          </h1>
          <p className="text-body text-ink-muted mt-1">{meta.tagline}</p>
          <p className="eyebrow text-ink-muted mt-3 tabular-nums">
            {open.length} open now · {vendors.length} {vendors.length === 1 ? 'stall' : 'stalls'}
            {viewer?.villageName ? ` · ${viewer.villageName}` : ''}
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-7 md:px-8 md:py-10">
        {vendors.length === 0 ? (
          <div className="rounded-xl2 border-ink/5 border bg-white p-10 text-center">
            <p className="font-display text-display-md text-ink font-bold">No stall here yet</p>
            <p className="text-body-sm text-ink-muted mx-auto mt-1.5 max-w-xs">
              Nothing in Umunnachi is listed under {category.title} yet. Send a runner and say what
              you need.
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
            {onToday.length > 0 ? (
              <>
                <section>
                  <SectionHeader
                    title={`On today at ${marketLabel(onToday, marketDay as string)}`}
                    subtitle="Market day, so these are the busiest"
                  />
                  <div className={GRID}>
                    {onToday.map((v) => (
                      <VendorCard key={v.id} vendor={v} marketDay={marketDay} />
                    ))}
                  </div>
                </section>

                {alsoOpen.length > 0 && (
                  <section className="mt-9">
                    <SectionHeader title="Also open" />
                    <div className={GRID}>
                      {alsoOpen.map((v) => (
                        <VendorCard key={v.id} vendor={v} marketDay={marketDay} />
                      ))}
                    </div>
                  </section>
                )}
              </>
            ) : (
              open.length > 0 && (
                <div className={GRID}>
                  {open.map((v) => (
                    <VendorCard key={v.id} vendor={v} marketDay={marketDay} />
                  ))}
                </div>
              )
            )}

            {closed.length > 0 && (
              <section className="mt-9">
                <SectionHeader
                  title="Closed today"
                  subtitle={
                    closed.length === 1
                      ? `You can look at the ${slug === 'food' ? 'menu' : 'shelf'}, but it is not taking orders.`
                      : `You can look at the ${slug === 'food' ? 'menu' : 'shelf'}, but they are not taking orders.`
                  }
                />
                <div className={GRID}>
                  {closed.map((v) => (
                    <VendorCard key={v.id} vendor={v} marketDay={marketDay} />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
