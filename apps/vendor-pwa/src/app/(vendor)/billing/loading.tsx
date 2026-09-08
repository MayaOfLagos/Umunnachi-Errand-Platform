import { CardSkeleton, HeroSkeleton } from '@/components/ahia/states';
import { Skeleton } from '@/components/ui/skeleton';

export default function BillingLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <HeroSkeleton />
      <CardSkeleton lines={4} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="rounded-card h-64" />
        ))}
      </div>
      <CardSkeleton lines={3} />
    </div>
  );
}
