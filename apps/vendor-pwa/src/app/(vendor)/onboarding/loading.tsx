import { CardSkeleton, HeroSkeleton } from '@/components/ahia/states';

/** Mirrors /onboarding: header, progress card, then one card per requirement. */
export default function OnboardingLoading() {
  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4" aria-busy>
      <HeroSkeleton />
      <CardSkeleton lines={2} />
      {Array.from({ length: 4 }, (_, i) => (
        <CardSkeleton key={i} lines={3} />
      ))}
    </div>
  );
}
