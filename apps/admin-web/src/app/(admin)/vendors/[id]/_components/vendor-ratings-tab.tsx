import { StarIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/admin/empty-state';
import { RelativeTime } from '@/components/admin/relative-time';
import type { VendorRatingRow } from '../_lib/queries';

export function VendorRatingsTab({ ratings }: { ratings: VendorRatingRow[] }) {
  if (ratings.length === 0) {
    return (
      <EmptyState
        icon={StarIcon}
        title="No ratings yet"
        description="Customer ratings for delivered orders appear here."
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {ratings.map((r) => (
        <div key={r.id} className="bg-card flex flex-col gap-2 rounded-xl border p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {Array.from({ length: 5 }, (_, i) => (
                <StarIcon
                  key={i}
                  className={
                    i < r.stars
                      ? 'size-4 fill-amber-400 text-amber-500'
                      : 'text-muted-foreground/30 size-4'
                  }
                />
              ))}
            </div>
            <RelativeTime className="text-muted-foreground text-xs" value={r.created_at} />
          </div>
          {r.comment && <p className="text-sm">{r.comment}</p>}
          <div className="flex flex-wrap items-center gap-1.5">
            {r.tags.map((tag) => (
              <Badge key={tag} variant="outline" className="capitalize">
                {tag.replace(/_/g, ' ')}
              </Badge>
            ))}
            <span className="text-muted-foreground ml-auto text-xs">
              {r.rater_name ?? 'Customer'}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
