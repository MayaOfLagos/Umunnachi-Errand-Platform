import { GridSkeleton, Skeleton } from '@/components/ui/skeleton';

/**
 * A category while its stalls are being read. The band keeps its height so the
 * grid below does not jump when the real page arrives; it stays on cream,
 * because the tint belongs to the category we are still loading.
 */
export default function CategoryLoading() {
  return (
    <div aria-busy="true">
      <section className="safe-top border-ink/5 bg-cream-100 border-b px-5 pb-6 pt-3 md:px-8">
        <Skeleton className="bg-cream-200 h-9 w-24 rounded-full md:hidden" />
        <div className="mt-4 max-w-2xl md:mt-0">
          <Skeleton className="h-14 w-14 rounded-2xl bg-white" />
          <Skeleton className="mt-3.5 h-8 w-44" />
          <Skeleton className="mt-2 h-4 w-64" />
          <Skeleton className="mt-3.5 h-3 w-40" />
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-7 md:px-8 md:py-10">
        <div className="mb-4">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="mt-1.5 h-3 w-48" />
        </div>
        <GridSkeleton count={6} />
      </div>
    </div>
  );
}
