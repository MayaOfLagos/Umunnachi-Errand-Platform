import type { Route } from 'next';
import Link from 'next/link';
import { StarIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardFooter, CardHeader, CardTitle } from '@/components/ahia/surface';
import { RelativeTime } from '@/components/ahia/display-client';
import { EmptyState } from '@/components/ahia/states';
import { StatCard } from '@/components/ahia/stat-card';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { RatingRow, RatingsSummaryRow } from '@/components/catalog/types';

export interface RatingsBoardProps {
  summary: RatingsSummaryRow | null;
  ratings: RatingRow[];
  activeStars: number | null;
}

function Stars({ value, size = 'sm' }: { value: number; size?: 'sm' | 'md' }) {
  const cls = size === 'md' ? 'size-4' : 'size-3.5';
  return (
    <div className="flex items-center gap-0.5" role="img" aria-label={`${value} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => (
        <StarIcon
          key={i}
          className={cn(cls, i < value ? 'fill-warn text-warn' : 'text-text-faint')}
          aria-hidden
        />
      ))}
    </div>
  );
}

function parseTagCounts(raw: unknown): { tag: string; count: number }[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (t): t is { tag: string; count: number } =>
        typeof t === 'object' && t !== null && 'tag' in t && 'count' in t,
    )
    .sort((a, b) => b.count - a.count);
}

function trendOf(now: number | null, prev: number | null): 'up' | 'down' | 'flat' | undefined {
  if (now == null || prev == null) return undefined;
  if (now > prev) return 'up';
  if (now < prev) return 'down';
  return 'flat';
}

export function RatingsBoard({ summary, ratings, activeStars }: RatingsBoardProps) {
  const total = summary?.ratings_count ?? 0;

  if (!summary || total === 0) {
    return (
      <EmptyState
        icon={StarIcon}
        title="No ratings yet"
        description="Once customers rate their orders, their feedback shows up here."
      />
    );
  }

  const distribution: { stars: number; count: number }[] = [
    { stars: 5, count: summary.stars_5 ?? 0 },
    { stars: 4, count: summary.stars_4 ?? 0 },
    { stars: 3, count: summary.stars_3 ?? 0 },
    { stars: 2, count: summary.stars_2 ?? 0 },
    { stars: 1, count: summary.stars_1 ?? 0 },
  ];
  const tagCounts = parseTagCounts(summary.tag_counts);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          title="Average rating"
          value={summary.rating_avg != null ? summary.rating_avg.toFixed(1) : '—'}
          hint={`${formatNumber(total)} ${total === 1 ? 'rating' : 'ratings'}`}
          icon={StarIcon}
        />
        <StatCard
          title="Last 30 days"
          value={summary.avg_30d != null ? summary.avg_30d.toFixed(1) : '—'}
          hint={
            summary.avg_prev_30d != null
              ? `${summary.avg_prev_30d.toFixed(1)} the 30 days before`
              : 'No earlier data yet'
          }
          trend={trendOf(summary.avg_30d, summary.avg_prev_30d)}
        />
        <StatCard
          title="Ratings (30 days)"
          value={formatNumber(summary.count_30d ?? 0)}
          hint="New ratings this window"
        />
        <StatCard
          title="Last rating"
          value={summary.last_rated_at ? <RelativeTime value={summary.last_rated_at} /> : '—'}
        />
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Distribution</CardTitle>
          </div>
        </CardHeader>
        <div className="flex flex-col gap-2">
          <Link
            href={'/ratings' as Route}
            className={cn(
              'rounded-control -mx-2 flex items-center gap-3 px-2 py-1 text-[13px] font-medium transition-colors',
              activeStars === null ? 'bg-accent-soft text-text' : 'hover:bg-accent-soft/60',
            )}
          >
            All ratings
            <span className="text-text-muted ml-auto tabular-nums">{formatNumber(total)}</span>
          </Link>
          {distribution.map(({ stars, count }) => {
            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
            return (
              <Link
                key={stars}
                href={`/ratings?stars=${stars}` as Route}
                className={cn(
                  'rounded-control -mx-2 flex items-center gap-3 px-2 py-1.5 transition-colors',
                  activeStars === stars ? 'bg-accent-soft' : 'hover:bg-accent-soft/60',
                )}
              >
                <span className="w-10 shrink-0 text-[13px] font-medium">{stars}★</span>
                <span className="bg-surface-2 h-2 flex-1 overflow-hidden rounded-full">
                  <span
                    className="bg-warn block h-full rounded-full"
                    style={{ width: `${pct}%` }}
                  />
                </span>
                <span className="text-text-muted w-16 shrink-0 text-right text-[12.5px] tabular-nums">
                  {formatNumber(count)} · {pct}%
                </span>
              </Link>
            );
          })}
        </div>
        {tagCounts.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-1.5">
            {tagCounts.map((t) => (
              <Badge key={t.tag} variant="secondary">
                {t.tag.replace(/_/g, ' ')} · {t.count}
              </Badge>
            ))}
          </div>
        )}
      </Card>

      <Card padded={false}>
        <div className="p-5 pb-0 lg:p-6 lg:pb-0">
          <CardTitle>
            {activeStars ? `${activeStars}-star ratings` : 'All ratings'} (
            {formatNumber(ratings.length)})
          </CardTitle>
        </div>
        {ratings.length === 0 ? (
          <div className="p-5 lg:p-6">
            <EmptyState
              variant="inline"
              icon={StarIcon}
              title="No ratings match this filter"
              description="Try a different star rating, or clear the filter."
            />
          </div>
        ) : (
          <ul className="divide-hairline flex flex-col divide-y px-5 lg:px-6">
            {ratings.map((r) => (
              <li key={r.id} className="flex flex-col gap-1.5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Stars value={r.stars ?? 0} />
                    <span className="font-medium">{r.customer_name ?? 'A customer'}</span>
                  </div>
                  <span className="text-meta">
                    {r.created_at && <RelativeTime value={r.created_at} />}
                  </span>
                </div>
                {r.comment && <p className="text-[13.5px]">{r.comment}</p>}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(r.tags ?? []).map((tag) => (
                    <Badge key={tag} variant="secondary" className="text-[10.5px]">
                      {tag.replace(/_/g, ' ')}
                    </Badge>
                  ))}
                  {r.order_id && r.order_ref && (
                    <Link
                      href={`/orders/${r.order_id}` as Route}
                      className="text-accent text-[12.5px] font-medium hover:underline"
                    >
                      Order #{r.order_ref}
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {/* This Card is `padded={false}`, so cancel the footer's bleed. */}
        <CardFooter className="mx-0 mb-0 lg:mx-0 lg:mb-0">
          Replying to ratings isn&apos;t available yet.
        </CardFooter>
      </Card>
    </div>
  );
}
