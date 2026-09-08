import {
  CardSkeleton,
  HeroSkeleton,
  ListSkeleton,
  StatCardSkeleton,
} from '@/components/ahia/states';

export default function PayoutsLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <HeroSkeleton />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <StatCardSkeleton key={i} />
        ))}
      </div>
      <CardSkeleton lines={4} />
      <ListSkeleton rows={4} />
    </div>
  );
}
