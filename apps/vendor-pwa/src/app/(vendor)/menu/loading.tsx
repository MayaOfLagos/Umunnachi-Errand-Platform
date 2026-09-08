import { PageHeader } from '@/components/ahia/display';
import { CardSkeleton } from '@/components/ahia/states';

export default function MenuLoading() {
  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4" aria-busy>
      <PageHeader
        title="Menu"
        description="What customers see on your stall page. Add dishes, set prices, and switch what's available today."
      />
      <CardSkeleton />
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}
