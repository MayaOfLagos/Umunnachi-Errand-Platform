import { CardSkeleton, HeroSkeleton } from '@/components/ahia/states';

/** Mirrors /profile: header, then the owner details card. */
export default function ProfileLoading() {
  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4" aria-busy>
      <HeroSkeleton />
      <CardSkeleton lines={5} />
    </div>
  );
}
