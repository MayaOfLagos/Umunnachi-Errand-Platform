import { StarIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/admin/empty-state';
import { RelativeTime } from '@/components/admin/relative-time';
import type { RunnerRatingRow } from '../_lib/queries';

export interface RatingsCardProps {
  ratings: RunnerRatingRow[];
}

export function RatingsCard({ ratings }: RatingsCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ratings received</CardTitle>
      </CardHeader>
      <CardContent>
        {ratings.length === 0 ? (
          <EmptyState
            bordered={false}
            size="sm"
            icon={StarIcon}
            title="No ratings yet"
            description="Ratings appear here once customers rate a delivered order."
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {ratings.map((r) => (
              <li key={r.id} className="border-b pb-3 last:border-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="flex items-center gap-0.5 text-sm font-medium">
                      {r.stars}
                      <StarIcon className="size-3.5 fill-current" />
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {r.raterName ?? 'A customer'}
                    </span>
                  </div>
                  <RelativeTime value={r.createdAt} className="text-muted-foreground text-xs" />
                </div>
                {r.tags.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {r.tags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="font-normal">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
                {r.comment && <p className="text-muted-foreground mt-1.5 text-sm">{r.comment}</p>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
