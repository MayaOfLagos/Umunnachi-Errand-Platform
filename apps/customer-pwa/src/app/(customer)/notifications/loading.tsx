import { Skeleton } from '@/components/ui/skeleton';

/**
 * Notifications, in skeleton: the back button and the title, then the one card.
 *
 * Every other route in the app has one and this one did not, so a tap on the
 * bell from the header left the previous screen on the glass until the new one
 * arrived. The page is a single honest empty state, so its skeleton is one
 * block of the same height — 780px settled, 780px here.
 */
export default function NotificationsLoading() {
  return (
    <div className="mx-auto max-w-2xl px-5 pt-4 md:px-8 md:pt-8" aria-busy="true">
      <div className="mb-6 flex items-center gap-3">
        <Skeleton className="h-11 w-11 shrink-0 rounded-full md:hidden" />
        <Skeleton className="h-8 w-48" />
      </div>
      <div className="border-ink/5 rounded-2xl border bg-white px-6 py-12 text-center">
        <Skeleton className="mx-auto h-14 w-14 rounded-2xl" />
        <Skeleton className="mx-auto mt-4 h-5 w-28" />
        <Skeleton className="mx-auto mt-2.5 h-3.5 w-64 max-w-full" />
        <Skeleton className="mx-auto mt-1.5 h-3.5 w-52 max-w-full" />
      </div>
    </div>
  );
}
