import { PageHeader } from '@/components/ahia/display';
import { ListSkeleton } from '@/components/ahia/states';
import { Skeleton } from '@/components/ui/skeleton';

export default function OrdersLoading() {
  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4" aria-busy>
      <PageHeader
        title="Orders"
        description="Accept, prepare, hand over."
        info="New orders arrive on their own — there is no need to refresh."
      />
      <Skeleton className="h-9 w-72" />
      <ListSkeleton rows={5} />
    </div>
  );
}
