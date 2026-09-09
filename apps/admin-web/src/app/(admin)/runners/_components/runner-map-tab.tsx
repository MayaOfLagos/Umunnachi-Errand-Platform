import type { Route } from 'next';
import { MapPinnedIcon } from 'lucide-react';
import { CopyButton } from '@/components/admin/copy-button';
import { EmptyState } from '@/components/admin/empty-state';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import type { RunnerDirectoryRow } from '../_lib/queries';

export interface RunnerMapTabProps {
  runners: RunnerDirectoryRow[];
  /** `Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY)`, computed server-side. */
  mapsConfigured: boolean;
}

/**
 * `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is empty in this environment, so this always
 * renders the designed fallback — the same online-runner list a map's pins would
 * show, as rows with a copyable coordinate pair. Never fakes a map.
 */
export function RunnerMapTab({ runners, mapsConfigured }: RunnerMapTabProps) {
  return (
    <div className="flex flex-col gap-4">
      <EmptyState
        icon={MapPinnedIcon}
        title="Map not configured"
        description={
          mapsConfigured
            ? 'The Google Maps key is set, but this tab has not been wired to the JS API yet — showing the list view.'
            : 'Set NEXT_PUBLIC_GOOGLE_MAPS_API_KEY to show live pins for online runners. Until then, here is the same data as a list — village, last position, and how long ago it was recorded.'
        }
      />

      {runners.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          No runner is online with a recorded position right now.
        </p>
      ) : (
        <div className="bg-card divide-border divide-y overflow-hidden rounded-xl border">
          {runners.map((r) => (
            <div key={r.user_id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div className="flex items-center gap-3">
                <UserChip
                  name={r.name}
                  phone={r.phone}
                  href={r.user_id ? (`/runners/${r.user_id}` as Route) : null}
                />
                <StatusBadge kind="runner" value={r.status} dot />
              </div>
              <div className="text-muted-foreground flex flex-wrap items-center gap-3 text-xs">
                <span>{r.village_name ?? '—'}</span>
                <RelativeTime value={r.location_recorded_at ?? r.last_seen_at} />
                {r.last_lat != null && r.last_lng != null && (
                  <span className="flex items-center gap-1 font-mono">
                    {r.last_lat.toFixed(5)}, {r.last_lng.toFixed(5)}
                    <CopyButton
                      value={`${r.last_lat},${r.last_lng}`}
                      label="Copy coordinates"
                      toastLabel="Coordinates"
                    />
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
