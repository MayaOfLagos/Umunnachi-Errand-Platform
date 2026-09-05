import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { VendorCard } from '@/components/vendor-card';
import { categories } from '@/data/categories';
import { vendorsByCategory, type Vendor } from '@/data/vendors';
import { cn } from '@/lib/cn';

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const category = categories.find((c) => c.slug === slug);
  if (!category || slug === 'errand') notFound();

  const list = vendorsByCategory(category.slug as Vendor['category']);
  const Icon = category.icon;

  return (
    <div>
      <section
        className={cn(
          'relative overflow-hidden bg-gradient-to-br px-5 pt-4 pb-8 text-white md:px-8 md:pt-8 md:pb-12',
          category.gradient,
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
          <h1 className="mt-4 font-display text-3xl font-bold md:text-4xl">
            {category.title}
          </h1>
          <p className="mt-1 max-w-md text-sm text-white/85 md:text-base">
            {category.tagline}
          </p>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-white/70">
            {list.length} {list.length === 1 ? 'vendor' : 'vendors'} · Ozzuh Village
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-6 md:px-8 md:py-10">
        {list.length === 0 ? (
          <div className="rounded-xl2 bg-white p-10 text-center shadow-soft">
            <p className="font-display text-lg font-bold text-ink">Coming soon</p>
            <p className="mt-1 text-sm text-ink-muted">
              We&apos;re onboarding vendors for this category — check back next week.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {list.map((v) => (
              <VendorCard key={v.id} vendor={v} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
