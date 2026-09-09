import { HeroSkeleton, PageHeaderSkeleton, StatCardSkeleton } from '@/components/oso/states';
import { StatGrid } from '@/components/oso/stat-card';

/** Today's real shape: header, the 64px online control, three stat cards. */
export default function TodayLoading() {
  return (
    <div className="flex flex-col gap-5">
      <PageHeaderSkeleton />
      <HeroSkeleton />
      <StatGrid>
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </StatGrid>
    </div>
  );
}
