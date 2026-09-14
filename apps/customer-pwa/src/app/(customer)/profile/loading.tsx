import { Skeleton } from '@/components/ui/skeleton';

/** The profile, in skeleton: header, two stats, referrals, three groups of rows, sign out. */
export default function ProfileLoading() {
  return (
    <div className="mx-auto max-w-3xl px-5 pt-4 md:px-8 md:pt-8" aria-busy="true">
      <div className="rounded-xl2 border-ink/5 flex items-center gap-4 border bg-white p-5">
        <Skeleton className="h-20 w-20 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-3.5 w-24" />
        </div>
      </div>
      <div className="divide-ink/5 border-ink/5 mt-3 grid grid-cols-2 divide-x rounded-2xl border bg-white">
        {[0, 1].map((i) => (
          <div key={i} className="px-3 py-3">
            <Skeleton className="mx-auto h-3 w-20" />
            <Skeleton className="mx-auto mt-2 h-5 w-16" />
          </div>
        ))}
      </div>
      {/* Whichever of the three referral blocks this customer gets — their own
          code, the row that takes a friend's, or the line saying one is
          already on — they are all one hairlined block about this tall. */}
      <div className="border-ink/5 mt-6 flex items-center gap-3 rounded-2xl border bg-white px-4 py-3">
        <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton className="h-3.5 w-40" />
          <Skeleton className="h-3 w-52" />
        </div>
      </div>

      {[3, 2, 1].map((rows, g) => (
        <div key={g} className="mt-6">
          <Skeleton className="mb-2 h-3 w-20" />
          <div className="divide-ink/5 border-ink/5 divide-y overflow-hidden rounded-2xl border bg-white">
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3">
                <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-32" />
                  <Skeleton className="h-3 w-44" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      <Skeleton className="mt-6 h-[52px] rounded-2xl" />
    </div>
  );
}
