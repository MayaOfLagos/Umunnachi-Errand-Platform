import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { StatusBadge } from '@/components/admin/status-badge';
import { loadBillingFeatures } from '@/components/vendor-admin/_lib/features-server';
import { loadVendorFormLookups } from '../_lib/queries';
import { VendorAccountTab } from './_components/vendor-account-tab';
import { VendorBillingTab } from './_components/vendor-billing-tab';
import { VendorHeaderActions } from './_components/vendor-header-actions';
import { VendorKycTab } from './_components/vendor-kyc-tab';
import { VendorLogsTab } from './_components/vendor-logs-tab';
import { VendorMenuTab } from './_components/vendor-menu-tab';
import { VendorOrdersTab } from './_components/vendor-orders-tab';
import { VendorOverviewTab } from './_components/vendor-overview-tab';
import { VendorPayoutsTab } from './_components/vendor-payouts-tab';
import { VendorRatingsTab } from './_components/vendor-ratings-tab';
import { VendorTabs } from './_components/vendor-tabs';
import {
  loadActivePlans,
  loadVendor,
  loadVendorAuditLog,
  loadVendorBilling,
  loadVendorEntitlements,
  loadVendorKycAnswers,
  loadVendorKycSummary,
  loadVendorMenuItems,
  loadVendorOrders,
  loadVendorPaymentHistory,
  loadVendorPayouts,
  loadVendorRatings,
  loadVendorRevenueSeries,
} from './_lib/queries';

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const vendor = await loadVendor(id);
  return { title: vendor?.name ?? 'Vendor' };
}

export default async function VendorDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { tab } = await searchParams;
  const vendor = await loadVendor(id);
  if (!vendor || !vendor.id) notFound();

  const [
    menuItems,
    orders,
    ratings,
    payouts,
    revenue,
    lookups,
    billing,
    entitlements,
    plans,
    payments,
    kycSummary,
    kycAnswers,
    auditLog,
    vendorFeatures,
  ] = await Promise.all([
    loadVendorMenuItems(vendor.id),
    loadVendorOrders(vendor.id),
    loadVendorRatings(vendor.id),
    vendor.owner_id ? loadVendorPayouts(vendor.owner_id) : Promise.resolve([]),
    loadVendorRevenueSeries(vendor.id),
    loadVendorFormLookups(),
    loadVendorBilling(vendor.id),
    loadVendorEntitlements(vendor.id),
    loadActivePlans(),
    loadVendorPaymentHistory(vendor.id),
    loadVendorKycSummary(vendor.id),
    loadVendorKycAnswers(vendor.id),
    loadVendorAuditLog(vendor.id),
    // What a stall feature switch may offer: the keys the platform really
    // enforces, never a list written in this app.
    loadBillingFeatures('vendor'),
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
        actions={
          <VendorHeaderActions
            vendor={vendor}
            lookups={lookups}
            kycStatus={kycSummary?.status ?? null}
          />
        }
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
        account={
          <VendorAccountTab
            vendorId={vendor.id}
            vendorName={vendor.name ?? 'this vendor'}
            billing={billing}
            entitlements={entitlements}
            features={vendorFeatures}
            starred={vendor.is_featured === true}
          />
        }
        billing={
          <VendorBillingTab
            vendorId={vendor.id}
            vendorName={vendor.name ?? 'this vendor'}
            billing={billing}
            plans={plans}
            payments={payments}
          />
        }
        kyc={
          <VendorKycTab
            vendorId={vendor.id}
            vendorName={vendor.name ?? 'this vendor'}
            vendorStatus={vendor.status}
            summary={kycSummary}
            answers={kycAnswers}
          />
        }
        logs={<VendorLogsTab rows={auditLog} />}
        defaultTab={tab}
      />
    </PageShell>
  );
}
