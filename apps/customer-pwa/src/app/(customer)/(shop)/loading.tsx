import {
  CategoryTileSkeleton,
  Skeleton,
  VendorCardSkeleton,
} from '@/components/ui/skeleton';

/**
 * The home page while the catalogue is being read.
 *
 * It lives in the `(shop)` route group rather than at `(customer)/` so it is
 * the fallback for `/` only — a home-shaped skeleton flashing in front of
 * `/wallet` or `/orders` would be worse than no skeleton at all. Each of those
 * routes brings its own.
 */
export default function HomeLoading() {
  return (
    <div className="mx-auto max-w-7xl" aria-busy="true">
      <div className="hidden px-8 pt-8 md:block">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="mt-2 h-4 w-48" />
      </div>

      <div className="grid gap-6 px-5 pt-4 md:grid-cols-3 md:gap-8 md:px-8 md:pt-8">
        <div className="min-w-0 space-y-6 md:col-span-2 md:space-y-8">
          {/* Market-day strip */}
          <Skeleton className="h-14 w-full rounded-xl2" />

          {/* Diaspora hero */}
          <Skeleton className="h-36 w-full rounded-xl2" />

          <section>
            <Skeleton className="h-6 w-56" />
            <Skeleton className="mt-2 h-4 w-44" />
            <div className="mt-4 grid grid-cols-3 gap-3 md:grid-cols-5 md:gap-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <CategoryTileSkeleton key={i} />
              ))}
            </div>
          </section>

          <section>
            <Skeleton className="h-6 w-44" />
            <Skeleton className="mt-2 h-4 w-52" />
            <div className="scroll-x -mx-5 mt-4 flex gap-4 px-5 pb-2 md:hidden">
              {Array.from({ length: 3 }).map((_, i) => (
                <VendorCardSkeleton key={i} compact />
              ))}
            </div>
            <div className="mt-4 hidden gap-4 md:grid md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <VendorCardSkeleton key={i} />
              ))}
            </div>
          </section>

          <section>
            <Skeleton className="h-6 w-40" />
            <Skeleton className="mt-2 h-4 w-60" />
            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <VendorCardSkeleton key={i} />
              ))}
            </div>
          </section>
        </div>

        <aside className="hidden space-y-6 md:block">
          <Skeleton className="h-32 w-full rounded-xl2" />
          <Skeleton className="h-40 w-full rounded-xl2" />
        </aside>
      </div>
    </div>
  );
}
