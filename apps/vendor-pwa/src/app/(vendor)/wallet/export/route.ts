/**
 * CSV export of the signed-in vendor's whole wallet ledger — not just the page on
 * screen. A plain read (no `vendorAction`; nothing is written), but still checks
 * the session, the vendor and the `wallet` entitlement before touching the table.
 */
import { NextResponse } from 'next/server';
import { createServerClient } from '@errand/api-client/server';
import { formatDateTime } from '@/lib/format';
import { featureLock, getVendorContext } from '@/lib/vendor';
import { cancelShareIds, cancelShareLabel } from '@/lib/cancel-share';

export const dynamic = 'force-dynamic';

function csvCell(value: string | number | null | undefined): string {
  const s = value == null ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET() {
  const ctx = await getVendorContext();
  if (!ctx?.vendor) {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  }
  const lock = await featureLock('wallet');
  if (lock) {
    return NextResponse.json({ error: 'feature_locked', reason: lock.reason }, { status: 403 });
  }

  const sb = await createServerClient();
  const { data, error } = await sb
    .from('vendor_wallet_ledger')
    .select('*')
    .eq('vendor_id', ctx.vendor.id)
    .order('created_at', { ascending: false })
    .limit(20_000);
  if (error) {
    return NextResponse.json({ error: 'query_failed', message: error.message }, { status: 500 });
  }
  // A cancellation's share for the food is labelled as what it is, not "Order earnings".
  const shares = await cancelShareIds(sb);
  const shareLabel = cancelShareLabel((ctx.vendor.category ?? 'food') === 'food', true);

  const header = [
    'Date',
    'Type',
    'Label',
    'Note',
    'Order ref',
    'Amount (₦)',
    'Amount (kobo)',
    'Balance after (₦)',
    'Status',
  ];
  const rows = (data ?? []).map((r) =>
    [
      formatDateTime(r.created_at),
      r.type ?? '',
      r.id && shares.has(r.id) ? shareLabel : (r.label ?? ''),
      r.note ?? '',
      r.order_ref ?? '',
      r.signed_kobo != null ? (r.signed_kobo / 100).toFixed(2) : '',
      r.signed_kobo ?? '',
      r.balance_after != null ? (r.balance_after / 100).toFixed(2) : '',
      r.status ?? '',
    ]
      .map(csvCell)
      .join(','),
  );
  const csv = [header.join(','), ...rows].join('\r\n');

  const filename = `wallet-${ctx.vendor.slug || ctx.vendor.id}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
