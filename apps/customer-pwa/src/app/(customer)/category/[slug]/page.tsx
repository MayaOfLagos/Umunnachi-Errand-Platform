import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { VendorCard } from '@/components/vendor-card';
import { CATEGORY_META, type CategorySlug } from '@/lib/catalogue/presentation';
import { getCategories, getMarketDay, getVendorsByCategory } from '@/lib/catalogue/queries';
import { getViewer } from '@/lib/viewer';
import type { VendorCategory } from '@/lib/catalogue/types';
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
  if (!isVendorCategory(slug)) return { title: 'Not found' };
  const meta = CATEGORY_META[slug];
  return { title: `${meta.title} — Errand`, description: meta.tagline };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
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
  const Icon = meta.icon;
  const open = vendors.filter((v) => v.isOpen);
  const closed = vendors.filter((v) => !v.isOpen);

  return (
    <div>
      <section
        className={cn(
          'relative overflow-hidden bg-gradient-to-br px-5 pb-8 pt-4 text-white md:px-8 md:pb-12 md:pt-8',
          meta.gradient,
        )}
      >
        <div className="grid-lines pointer-events-none absolute inset-0 opacity-30" />
        <div className="pointer-events-none absolute -right-8 -top-8 h-40 w-40 rounded-full bg-white/10 blur-2xl" />

        <Link
          href="/"
          className="relative inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold text-white/90 backdrop-blur transition hover:bg-white/20 md:hidden"
        >
          <ChevronLeft className="h-4 w-4" />
          Home
        </Link>

        <div className="relative mt-4 max-w-3xl md:mt-6">
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/15 backdrop-blur">
            <Icon className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-3xl font-bold md:text-4xl">{category.title}</h1>
          <p className="mt-1 max-w-md text-sm text-white/85 md:text-base">{meta.tagline}</p>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-white/70">
            {open.length} open now · {vendors.length}{' '}
            {vendors.length === 1 ? 'stall' : 'stalls'}
            {viewer?.villageName ? ` · ${viewer.villageName}` : ''}
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-6 md:px-8 md:py-10">
        {vendors.length === 0 ? (
          <div className="rounded-xl2 bg-white p-10 text-center shadow-soft">
            <p className="font-display text-lg font-bold text-ink">Coming soon</p>
            <p className="mt-1 text-sm text-ink-muted">
              We&apos;re onboarding vendors for this category — check back next week.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {open.map((v) => (
                <VendorCard key={v.id} vendor={v} marketDay={marketDay} />
              ))}
            </div>

            {closed.length > 0 && (
              <section className="mt-10">
                <h2 className="mb-3 font-display text-lg font-bold text-ink">Closed today</h2>
                <p className="mb-4 text-sm text-ink-muted">
                  You can look at the menu, but they are not taking orders right now.
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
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
