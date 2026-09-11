import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import type { MenuItemRow, VendorRow } from '@/components/commerce/types';

export async function loadVendor(id: string): Promise<VendorRow | null> {
  const sb = await createServerClient();
  const { data } = await sb.from('admin_vendors').select('*').eq('id', id).maybeSingle();
  return (data as VendorRow | null) ?? null;
}

export async function loadVendorMenuItems(vendorId: string): Promise<MenuItemRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_menu_items')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('kind', { ascending: true })
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });
  if (error) return [];
  return (data ?? []) as MenuItemRow[];
}

export type VendorOrderRow = Database['public']['Views']['admin_orders']['Row'];

export async function loadVendorOrders(vendorId: string): Promise<VendorOrderRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_orders')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('placed_at', { ascending: false })
    .limit(30);
  if (error) return [];
  return (data ?? []) as VendorOrderRow[];
}

export interface VendorRatingRow {
  id: string;
  stars: number;
  comment: string | null;
  tags: string[];
  created_at: string;
  order_id: string;
  rater_name: string | null;
}

export async function loadVendorRatings(vendorId: string): Promise<VendorRatingRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('ratings')
    .select(
      'id, stars, comment, tags, created_at, order_id, rater:profiles!ratings_rater_id_fkey(display_name)',
    )
    .eq('rated_vendor_id', vendorId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return [];
  return (data ?? []).map((r) => ({
    id: r.id,
    stars: r.stars,
    comment: r.comment,
    tags: r.tags ?? [],
    created_at: r.created_at,
    order_id: r.order_id,
    rater_name: (r.rater as { display_name: string } | null)?.display_name ?? null,
  }));
}

export type VendorPayoutRow = Database['public']['Views']['admin_payouts']['Row'];

export async function loadVendorPayouts(ownerId: string): Promise<VendorPayoutRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_payouts')
    .select('*')
    .eq('user_id', ownerId)
    .order('requested_at', { ascending: false })
    .limit(30);
  if (error) return [];
  return (data ?? []) as VendorPayoutRow[];
}

// ---------------------------------------------------------------------------
// Billing (Account + Billing tabs)
// ---------------------------------------------------------------------------

export type VendorBillingRow = Database['public']['Views']['admin_vendor_billing']['Row'];

export async function loadVendorBilling(vendorId: string): Promise<VendorBillingRow | null> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_vendor_billing')
    .select('*')
    .eq('vendor_id', vendorId)
    .maybeSingle();
  if (error) return null;
  return (data as VendorBillingRow | null) ?? null;
}

/** `vendor_entitlements(_vendor_id)` — the same shape the vendor sees, with reasons. */
export interface VendorEntitlements {
  vendor_id: string;
  onboarding_complete: boolean;
  kyc_status: string;
  mode: string;
  plan: { id: string; code: string; name: string; price_kobo: number; interval: string } | null;
  status: string;
  period_end: string | null;
  grace_ends_at: string | null;
  in_grace: boolean;
  lapsed: boolean;
  exempt: boolean;
  fee_pct: number | null;
  fee_source: string | null;
  features: Record<string, boolean>;
  reasons: Record<string, string>;
  locked_features: string[];
}

export async function loadVendorEntitlements(vendorId: string): Promise<VendorEntitlements | null> {
  const sb = await createServerClient();
  const { data, error } = await sb.rpc('vendor_entitlements', { _vendor_id: vendorId });
  if (error || !data) return null;
  return data as unknown as VendorEntitlements;
}

export interface PlanOption {
  id: string;
  name: string;
  code: string;
  price_kobo: number;
  interval: string;
}

export async function loadActivePlans(): Promise<PlanOption[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_subscription_plans')
    .select('id, name, code, price_kobo, interval, is_active')
    // A vendor can only be put on a vendor plan -- and the database enforces it
    // too (billing__assert_plan_audience), so an unfiltered list here would be a
    // picker full of options that fail on save.
    .eq('audience', 'vendor')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });
  if (error) return [];
  return (data ?? [])
    .filter((p): p is typeof p & { id: string; name: string; code: string } =>
      Boolean(p.id && p.name && p.code),
    )
    .map((p) => ({
      id: p.id,
      name: p.name,
      code: p.code,
      price_kobo: p.price_kobo ?? 0,
      interval: p.interval ?? 'month',
    }));
}

export type VendorPaymentRow = Database['public']['Views']['vendor_subscription_history']['Row'];

export async function loadVendorPaymentHistory(vendorId: string): Promise<VendorPaymentRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('vendor_subscription_history')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return [];
  return (data ?? []) as VendorPaymentRow[];
}

// ---------------------------------------------------------------------------
// KYC (KYC tab)
// ---------------------------------------------------------------------------

export type VendorKycQueueRow = Database['public']['Views']['admin_kyc_queue']['Row'];

export async function loadVendorKycSummary(vendorId: string): Promise<VendorKycQueueRow | null> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_kyc_queue')
    .select('*')
    .eq('vendor_id', vendorId)
    .maybeSingle();
  if (error) return null;
  return (data as VendorKycQueueRow | null) ?? null;
}

export type VendorKycAnswerRow = Database['public']['Views']['admin_kyc_answers']['Row'];

export async function loadVendorKycAnswers(vendorId: string): Promise<VendorKycAnswerRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_kyc_answers')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('sort_order', { ascending: true });
  if (error) return [];
  return (data ?? []) as VendorKycAnswerRow[];
}

// ---------------------------------------------------------------------------
// Logs (Logs tab)
// ---------------------------------------------------------------------------

export type VendorAuditLogRow = Database['public']['Views']['admin_vendor_audit_log']['Row'];

export async function loadVendorAuditLog(vendorId: string): Promise<VendorAuditLogRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_vendor_audit_log')
    .select('*')
    .eq('vendor_id', vendorId)
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) return [];
  return (data ?? []) as VendorAuditLogRow[];
}

export interface RevenueDay {
  day: string;
  revenue_kobo: number;
  orders: number;
}

/** 30-day daily revenue for this vendor, computed from `orders` directly — no extra view
 * needed (delivered orders, grouped by delivery date in Africa/Lagos). */
export async function loadVendorRevenueSeries(vendorId: string): Promise<RevenueDay[]> {
  const sb = await createServerClient();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await sb
    .from('orders')
    .select('delivered_at, total_kobo')
    .eq('vendor_id', vendorId)
    .eq('status', 'delivered')
    .gte('delivered_at', since);
  if (error || !data) return [];

  const byDay = new Map<string, { revenue: number; orders: number }>();
  for (const row of data) {
    if (!row.delivered_at) continue;
    const day = row.delivered_at.slice(0, 10);
    const cur = byDay.get(day) ?? { revenue: 0, orders: 0 };
    cur.revenue += row.total_kobo ?? 0;
    cur.orders += 1;
    byDay.set(day, cur);
  }

  const days: RevenueDay[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    const entry = byDay.get(key);
    days.push({ day: key, revenue_kobo: entry?.revenue ?? 0, orders: entry?.orders ?? 0 });
  }
  return days;
}
