import { CardSkeleton, ListSkeleton, PageHeaderSkeleton } from '@/components/oso/states';

/** Matches the real page: sign-in card, phone-change card, sessions, activity list. */
export default function SecurityLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy aria-label="Loading">
      <PageHeaderSkeleton />
      <CardSkeleton lines={2} />
      <CardSkeleton lines={1} />
      <CardSkeleton lines={2} />
      <ListSkeleton rows={4} />
    </div>
  );
}
