import {
  HeroSkeleton,
  ListSkeleton,
  PageHeaderSkeleton,
  StatCardSkeleton,
} from '@/components/oso/states';

export default function WalletLoading() {
  return (
    <div className="flex flex-col gap-5" aria-busy aria-label="Loading wallet">
      <PageHeaderSkeleton />
      <HeroSkeleton />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <ListSkeleton rows={6} />
    </div>
  );
}
