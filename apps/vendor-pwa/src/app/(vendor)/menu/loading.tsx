import { PageHeader } from '@/components/ahia/display';
import { CardSkeleton } from '@/components/ahia/states';

export default function MenuLoading() {
  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4" aria-busy>
      <PageHeader
        title="Menu"
        description="What customers see on your stall."
        info="Switching an item off hides it from customers today without deleting it, so tomorrow you can switch it back on rather than adding it again."
      />
      <CardSkeleton />
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}
