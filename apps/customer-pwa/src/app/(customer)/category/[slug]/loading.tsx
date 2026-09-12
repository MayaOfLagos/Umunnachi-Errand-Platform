import { Skeleton, VendorCardSkeleton } from '@/components/ui/skeleton';

/**
 * A category while its stalls are being read. The hero keeps its height so the
 * grid below does not jump when the real page arrives; its gradient is not
 * known yet, because the gradient belongs to the category we are loading.
 */
export default function CategoryLoading() {
  return (
    <div aria-busy="true">
      <section className="relative overflow-hidden bg-gradient-to-br from-cream-200 to-cream-100 px-5 pb-8 pt-4 md:px-8 md:pb-12 md:pt-8">
        <Skeleton className="h-8 w-24 rounded-full bg-white/60 md:hidden" />
        <div className="mt-4 max-w-3xl md:mt-6">
          <Skeleton className="h-14 w-14 rounded-2xl bg-white/60" />
          <Skeleton className="mt-4 h-9 w-48 bg-white/60" />
          <Skeleton className="mt-2 h-4 w-64 bg-white/60" />
          <Skeleton className="mt-4 h-3 w-40 bg-white/60" />
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-6 md:px-8 md:py-10">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <VendorCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </div>
  );
}
