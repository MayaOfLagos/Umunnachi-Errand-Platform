import { HeroSkeleton, CardSkeleton } from '@/components/ahia/states';

export default function OrderDetailLoading() {
  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4" aria-busy>
      <HeroSkeleton />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <CardSkeleton lines={5} />
          <CardSkeleton lines={4} />
        </div>
        <div className="flex flex-col gap-4">
          <CardSkeleton lines={3} />
          <CardSkeleton lines={2} />
        </div>
      </div>
    </div>
  );
}
