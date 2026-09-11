import { CardSkeleton, HeroSkeleton, PageHeaderSkeleton } from '@/components/oso/states';

/**
 * The rate hero, the notice, the payout lines, the break-even and three tier
 * cards — the real page's blocks in the real page's order (`01-DESIGN.md` §11).
 * Never a spinner.
 */
export default function PlanLoading() {
  return (
    <div className="flex flex-col gap-5" aria-busy aria-label="Loading your plan">
      <PageHeaderSkeleton />
      <HeroSkeleton />
      <CardSkeleton lines={2} />
      <CardSkeleton lines={3} />
      <CardSkeleton lines={4} />
      <CardSkeleton lines={6} />
      <CardSkeleton lines={6} />
    </div>
  );
}
