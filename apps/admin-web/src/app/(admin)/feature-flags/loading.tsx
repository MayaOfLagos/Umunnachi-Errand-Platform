import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function FeatureFlagsLoading() {
  return (
    <PageShell crumbs={[{ label: 'Platform' }, { label: 'Feature flags' }]}>
      <PageHeader
        title="Feature flags"
        description="Product switches, live for everyone."
        info="Flipping a flag takes effect immediately for every user — there is no deploy and no gradual rollout. Flags are seeded by migrations, so one only appears here once the code that reads it has shipped."
        actions={<Skeleton className="h-8 w-44" />}
      />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 rounded-lg border p-3">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-full max-w-md" />
              <Skeleton className="h-3 w-56" />
            </div>
            <Skeleton className="h-5 w-9 shrink-0 rounded-full" />
          </div>
        ))}
      </div>
    </PageShell>
  );
}
