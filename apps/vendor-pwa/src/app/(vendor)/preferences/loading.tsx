import { CardSkeleton, HeroSkeleton } from '@/components/ahia/states';

/** Mirrors /preferences: header, then the appearance and accent cards. */
export default function PreferencesLoading() {
  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4" aria-busy>
      <HeroSkeleton />
      <CardSkeleton lines={3} />
      <CardSkeleton lines={4} />
    </div>
  );
}
