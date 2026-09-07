import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { StatusBadge } from '@/components/admin/status-badge';
import { loadVendorFormLookups } from '../_lib/queries';
import { VendorHeaderActions } from './_components/vendor-header-actions';
import { VendorMenuTab } from './_components/vendor-menu-tab';
import { VendorOrdersTab } from './_components/vendor-orders-tab';
import { VendorOverviewTab } from './_components/vendor-overview-tab';
import { VendorPayoutsTab } from './_components/vendor-payouts-tab';
import { VendorRatingsTab } from './_components/vendor-ratings-tab';
import { VendorTabs } from './_components/vendor-tabs';
import {
  loadVendor,
  loadVendorMenuItems,
  loadVendorOrders,
  loadVendorPayouts,
  loadVendorRatings,
  loadVendorRevenueSeries,
} from './_lib/queries';

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const vendor = await loadVendor(id);
  return { title: vendor?.name ?? 'Vendor' };
}

export default async function VendorDetailPage({ params }: PageProps) {
  const { id } = await params;
  const vendor = await loadVendor(id);
  if (!vendor || !vendor.id) notFound();

  const [menuItems, orders, ratings, payouts, revenue, lookups] = await Promise.all([
    loadVendorMenuItems(vendor.id),
    loadVendorOrders(vendor.id),
    loadVendorRatings(vendor.id),
    vendor.owner_id ? loadVendorPayouts(vendor.owner_id) : Promise.resolve([]),
    loadVendorRevenueSeries(vendor.id),
    loadVendorFormLookups(),
  ]);

  return (
    <PageShell
      crumbs={[
        { label: 'Commerce' },
        { label: 'Vendors', href: '/vendors' },
        { label: vendor.name ?? 'Vendor' },
      ]}
    >
      <PageHeader
        backHref="/vendors"
        backLabel="Vendors"
        title={vendor.name}
        badge={<StatusBadge kind="vendor" value={vendor.status} dot />}
        meta={
          <>
            {vendor.is_verified && <span>Verified</span>}
            {vendor.is_featured && <span>Featured</span>}
            <span>{vendor.market_name ?? 'No market'}</span>
            <span>{vendor.village_name ?? 'No village'}</span>
          </>
        }
        actions={<VendorHeaderActions vendor={vendor} lookups={lookups} />}
      />

      <VendorTabs
        overview={<VendorOverviewTab vendor={vendor} revenue={revenue} />}
        menu={
          <VendorMenuTab
            vendorId={vendor.id}
            vendorName={vendor.name ?? 'this vendor'}
            items={menuItems}
          />
        }
        orders={<VendorOrdersTab vendorId={vendor.id} orders={orders} />}
        ratings={<VendorRatingsTab ratings={ratings} />}
        payouts={<VendorPayoutsTab payouts={payouts} />}
      />
    </PageShell>
  );
}
