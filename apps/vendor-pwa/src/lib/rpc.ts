/**
 * Typed shim for the `vendor_*` RPCs and views from the contract that are not yet
 * in the generated `Database` types. When Obi's migration lands and `pnpm db:types`
 * runs, callers can switch to `sb.rpc(...)` / `sb.from(...)` directly; until then
 * this is the one place the cast lives.
 *
 *   const state = await vendorRpc(sb, 'vendor_set_open', { _vendor_id, _open: true, _note: null });
 *   const rows = await fromView<VendorNotification>(sb, 'vendor_notifications').select('*');
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PostgrestLike } from '@/lib/actions-types';

/** Contract shapes — args and results per RPC. Extend as the contract grows. */
export interface VendorRpcMap {
  vendor_set_open: {
    args: { _vendor_id: string; _open: boolean; _note: string | null };
    returns: { status: 'open' | 'closed'; opened_at?: string | null; event_id?: string } & Record<
      string,
      unknown
    >;
  };
  vendor_log_event: {
    args: { _action: string; _meta: Record<string, unknown> };
    returns: null;
  };
  vendor_mark_notifications_read: {
    args: { _ids: string[] };
    returns: null;
  };
  vendor_update_preferences: {
    args: { _prefs: Record<string, unknown> };
    returns: Record<string, unknown>;
  };
  vendor_entitlements: {
    args: { _vendor_id?: string | null };
    returns: Record<string, unknown>;
  };
}

export type VendorRpcName = keyof VendorRpcMap;

type LooseRpc = (
  fn: string,
  args?: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: PostgrestLike | null }>;

/** Any Supabase client; the generic arity differs between ssr and supabase-js. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyClient = SupabaseClient<any, any, any>;

/** Call a contract RPC. Throws the PostgREST error so `vendorAction` can translate it. */
export async function vendorRpc<N extends VendorRpcName>(
  sb: AnyClient,
  name: N,
  args: VendorRpcMap[N]['args'],
): Promise<VendorRpcMap[N]['returns']> {
  const rpc = sb.rpc.bind(sb) as unknown as LooseRpc;
  const { data, error } = await rpc(name, args as Record<string, unknown>);
  if (error) throw error;
  return data as VendorRpcMap[N]['returns'];
}

/** Contract view row shapes. */
export interface VendorNotification {
  id: string;
  title: string;
  body: string | null;
  kind: string;
  order_id: string | null;
  read_at: string | null;
  created_at: string;
}

export interface VendorDashboardToday {
  vendor_id: string;
  orders_today: number;
  revenue_today_kobo: number;
  pending_count: number;
  preparing_count: number;
  ready_count: number;
  avg_accept_seconds_7d: number | null;
  rating_avg: number | null;
  rating_count: number;
  low_stock_count: number;
  wallet_balance_kobo: number;
  is_open: boolean;
  market_day: string;
}

export interface VendorAttendanceEvent {
  id: string;
  vendor_id: string;
  actor_id: string | null;
  action: 'open' | 'close';
  note: string | null;
  source: 'vendor' | 'admin' | 'system';
  created_at: string;
}

export type VendorViewName =
  | 'vendor_notifications'
  | 'vendor_dashboard_today'
  | 'vendor_attendance_events'
  | 'vendor_audit_log';

/**
 * `sb.from()` for a contract view/table the generated types do not know yet.
 * The row type is what you assert; keep it equal to the contract.
 */
export function fromView<Row extends Record<string, unknown>>(sb: AnyClient, name: VendorViewName) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (sb as any).from(name) as ReturnType<SupabaseClient<never>['from']> & {
    select: (cols?: string) => PostgrestQuery<Row>;
  };
}

/** The subset of the PostgREST builder our shell uses, typed on the contract row. */
export interface PostgrestQuery<Row> extends PromiseLike<{
  data: Row[] | null;
  error: PostgrestLike | null;
  count: number | null;
}> {
  eq(column: string, value: unknown): PostgrestQuery<Row>;
  is(column: string, value: null | boolean): PostgrestQuery<Row>;
  in(column: string, values: readonly unknown[]): PostgrestQuery<Row>;
  order(column: string, opts?: { ascending?: boolean; nullsFirst?: boolean }): PostgrestQuery<Row>;
  limit(n: number): PostgrestQuery<Row>;
  range(from: number, to: number): PostgrestQuery<Row>;
  maybeSingle(): PromiseLike<{ data: Row | null; error: PostgrestLike | null }>;
  single(): PromiseLike<{ data: Row | null; error: PostgrestLike | null }>;
}

/** PostgREST "relation does not exist" / "function does not exist" — the migration is not on main yet. */
export function isMissingRelation(error: PostgrestLike | null | undefined): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  return (
    code === '42P01' ||
    code === '42883' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    /does not exist|Could not find the (function|table)/i.test(error.message)
  );
}
