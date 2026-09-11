import { CardSkeleton, HeroSkeleton, PageHeaderSkeleton } from '@/components/oso/states';

/**
 * The hero, the grace card, the five components and the next grade — the same
 * blocks in the same order as the real page, so nothing shifts when the score
 * lands. Never a spinner (`01-DESIGN.md` §11).
 */
export default function ScoreLoading() {
  return (
    <div className="flex flex-col gap-5" aria-busy aria-label="Loading your score">
      <PageHeaderSkeleton />
      <HeroSkeleton />
      <CardSkeleton lines={2} />
      <CardSkeleton lines={5} />
      <CardSkeleton lines={2} />
    </div>
  );
}
