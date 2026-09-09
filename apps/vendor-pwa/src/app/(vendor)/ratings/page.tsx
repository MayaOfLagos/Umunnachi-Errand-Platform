import type { Metadata } from 'next';
import { createServerClient } from '@errand/api-client/server';
import { LockedState } from '@/components/ahia/gate';
import { PageHeader } from '@/components/ahia/display';
import { ErrorState } from '@/components/ahia/states';
import { RatingsBoard } from '@/components/catalog/ratings-board';
import { featureLock, getVendorContext } from '@/lib/vendor';

export const metadata: Metadata = { title: 'Ratings' };

export default async function RatingsPage({
  searchParams,
}: {
  searchParams: Promise<{ stars?: string }>;
}) {
  const lock = await featureLock('ratings');
  if (lock) return <LockedState feature="ratings" reason={lock.reason} />;

  const { stars } = await searchParams;
  const activeStars = ['1', '2', '3', '4', '5'].includes(stars ?? '') ? Number(stars) : null;

  const ctx = await getVendorContext();
  const vendorId = ctx?.vendor?.id ?? '';
  const sb = await createServerClient();

  let ratingsQuery = sb
    .from('vendor_ratings')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (activeStars) ratingsQuery = ratingsQuery.eq('stars', activeStars);

  const [{ data: summary, error: summaryError }, { data: ratings, error: ratingsError }] =
    await Promise.all([
      sb.from('vendor_ratings_summary').select('*').eq('vendor_id', vendorId).maybeSingle(),
      ratingsQuery,
    ]);

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader
        title="Ratings"
        description="What customers say about their orders."
        info="Ratings come straight from the customer after delivery and cannot be edited or removed, by you or by us."
      />
      {summaryError || ratingsError ? (
        <ErrorState message="Could not load your ratings. Refresh to try again." />
      ) : (
        <RatingsBoard summary={summary} ratings={ratings ?? []} activeStars={activeStars} />
      )}
    </div>
  );
}
