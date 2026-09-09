import { CardSkeleton, HeroSkeleton, ListSkeleton } from '@/components/ahia/states';

/** Mirrors /security: header, the "Signing in" card, then the recent-activity list. */
export default function SecurityLoading() {
  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4" aria-busy>
      <HeroSkeleton />
      <CardSkeleton lines={3} />
      <ListSkeleton rows={6} />
    </div>
  );
}
