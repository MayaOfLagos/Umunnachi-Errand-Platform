import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';

type Views = Database['public']['Views'];

export type MoneyKpis = Views['admin_money_kpis']['Row'];
export type EarningsDay = Views['admin_platform_earnings_daily']['Row'];
export type SourceRecon = Views['admin_platform_ledger_recon']['Row'];
export type CommissionBand = Views['admin_runner_commission_by_band']['Row'];
export type RunnerContribution = Views['admin_platform_earnings_by_runner']['Row'];
export type VendorContribution = Views['admin_platform_earnings_by_vendor']['Row'];

export interface RevenueData {
  kpis: MoneyKpis | null;
  days: EarningsDay[];
  sources: SourceRecon[];
  bands: CommissionBand[];
  runners: RunnerContribution[];
  vendors: VendorContribution[];
  error: string | null;
}

/**
 * One round trip per view. Every one of them is admin-gated in the database
 * (`where has_role(auth.uid(), 'admin')`), so a non-admin reaching this page
 * gets empty arrays rather than somebody else's money.
 */
export async function loadRevenue(): Promise<RevenueData> {
  const sb = await createServerClient();
  const [kpis, days, sources, bands, runners, vendors] = await Promise.all([
    sb.from('admin_money_kpis').select('*').maybeSingle(),
    sb.from('admin_platform_earnings_daily').select('*').order('day', { ascending: true }),
    sb.from('admin_platform_ledger_recon').select('*'),
    sb.from('admin_runner_commission_by_band').select('*').order('band', { ascending: true }),
    sb
      .from('admin_platform_earnings_by_runner')
      .select('*')
      .order('net_kobo', { ascending: false }),
    sb
      .from('admin_platform_earnings_by_vendor')
      .select('*')
      .order('net_kobo', { ascending: false }),
  ]);

  const error =
    [kpis, days, sources, bands, runners, vendors].map((r) => r.error?.message).find(Boolean) ??
    null;

  return {
    kpis: (kpis.data as MoneyKpis | null) ?? null,
    days: (days.data ?? []) as EarningsDay[],
    sources: (sources.data ?? []) as SourceRecon[],
    bands: (bands.data ?? []) as CommissionBand[],
    runners: (runners.data ?? []) as RunnerContribution[],
    vendors: (vendors.data ?? []) as VendorContribution[],
    error,
  };
}

/**
 * Paid subscriptions, straight from `subscription_payments`. The revenue page
 * reads the ledger for everything; this is the one cross-check, because
 * subscription income only started reaching the ledger in `20260911000007` and
 * a silent divergence between the two is exactly the failure that made this
 * slice necessary in the first place.
 */
export interface SubscriptionCheck {
  paid_kobo: number;
  payments: number;
  ledger_kobo: number;
}

export async function loadSubscriptionCheck(): Promise<SubscriptionCheck | null> {
  const sb = await createServerClient();
  const [payments, ledger] = await Promise.all([
    sb.from('subscription_payments').select('amount_kobo').eq('status', 'paid'),
    sb
      .from('platform_ledger')
      .select('signed_kobo, source')
      .in('source', ['vendor_subscription', 'runner_subscription']),
  ]);
  if (payments.error || ledger.error) return null;
  return {
    paid_kobo: (payments.data ?? []).reduce((s, r) => s + (r.amount_kobo ?? 0), 0),
    payments: (payments.data ?? []).length,
    ledger_kobo: (ledger.data ?? []).reduce((s, r) => s + (r.signed_kobo ?? 0), 0),
  };
}
