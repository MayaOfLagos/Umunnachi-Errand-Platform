import { CardSkeleton, PageHeaderSkeleton } from '@/components/oso/states';

export default function PreferencesLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy aria-label="Loading">
      <PageHeaderSkeleton />
      <CardSkeleton lines={1} />
    </div>
  );
}
