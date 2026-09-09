import { PageHeader } from '@/components/ahia/display';
import { CardSkeleton, StatCardSkeleton } from '@/components/ahia/states';

export default function RatingsLoading() {
  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4" aria-busy>
      <PageHeader
        title="Ratings"
        description="What customers say about their orders."
        info="Ratings come straight from the customer after delivery and cannot be edited or removed, by you or by us."
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}
