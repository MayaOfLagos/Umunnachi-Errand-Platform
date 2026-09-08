import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/ahia/display';
import { formatDateTime } from '@/lib/format';
import { getVendorContext } from '@/lib/vendor';
import { StoreForm } from '@/app/(vendor)/settings/_components/store-form';

export const metadata: Metadata = { title: 'Store' };

export default async function SettingsPage() {
  const ctx = await getVendorContext();
  if (!ctx?.vendor) redirect('/unauthorized');
  const vendorId = ctx.vendor.id;
  const sb = await createServerClient();

  const [{ data: store }, { data: markets }, { data: villages }, { data: lastChange }] =
    await Promise.all([
      sb.from('vendor_store').select('*').eq('id', vendorId).maybeSingle(),
      sb.from('markets').select('id, name, location').order('name'),
      sb.from('villages').select('id, name').order('name'),
      sb
        .from('vendor_audit_log')
        .select('created_at')
        .eq('vendor_id', vendorId)
        .eq('action', 'store.updated')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader title="Store" description="The details customers and runners see." />
      <StoreForm
        initial={{
          name: store?.name ?? '',
          tagline: store?.tagline ?? '',
          category: store?.category ?? 'food',
          marketId: store?.market_id ?? '',
          villageId: store?.village_id ?? '',
          lat: store?.lat ?? null,
          lng: store?.lng ?? null,
          phone: store?.phone ?? '',
          opensAt: store?.opens_at ?? '',
          closesAt: store?.closes_at ?? '',
          minOrderKobo: store?.min_order_kobo ?? 0,
        }}
        markets={(markets ?? []).map((m) => ({
          id: m.id,
          name: m.name,
          location: m.location as string | null,
        }))}
        villages={villages ?? []}
        lastChanged={lastChange?.created_at ? formatDateTime(lastChange.created_at) : null}
      />
    </div>
  );
}
