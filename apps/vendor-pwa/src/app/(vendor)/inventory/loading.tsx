import { PageHeader } from '@/components/ahia/display';
import { CardSkeleton } from '@/components/ahia/states';

export default function InventoryLoading() {
  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4" aria-busy>
      <PageHeader
        title="Inventory"
        description="What you have on hand. Restock, adjust counts, and see the history behind every number."
      />
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}
