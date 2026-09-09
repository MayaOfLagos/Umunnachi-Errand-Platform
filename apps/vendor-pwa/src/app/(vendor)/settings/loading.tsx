import { CardSkeleton, HeroSkeleton } from '@/components/ahia/states';

/** Mirrors /settings (Store): header, then the stall detail cards. */
export default function StoreSettingsLoading() {
  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4" aria-busy>
      <HeroSkeleton />
      <CardSkeleton lines={5} />
      <CardSkeleton lines={4} />
    </div>
  );
}
