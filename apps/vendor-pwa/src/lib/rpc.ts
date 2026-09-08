/**
 * Row/JSON shapes for the vendor contract, plus a typed shim for the few RPCs whose
 * migration is still on Obi's branch (not yet in `packages/db-types`).
 *
 * Rule: if `Database` knows the function or view, call `sb.rpc()` / `sb.from()` directly
 * (typed). Only contract items listed in `PendingRpcMap` go through `vendorRpc()`; when
 * `pnpm db:types` catches up, move the call to `sb.rpc()` and delete the entry here.
 */
import type { createBrowserClient } from '@errand/api-client/browser';
import type { Database } from '@errand/db-types';
import type { PostgrestLike } from '@/lib/actions-types';

/** Any of our Supabase clients (server and browser share the ssr client shape). */
export type AnyClient = ReturnType<typeof createBrowserClient>;

export type Json = Database['public']['Tables']['vendors']['Row']['preferences'];

export type VendorStoreRow = Database['public']['Views']['vendor_store']['Row'];
export type VendorDashboardRow = Database['public']['Views']['vendor_dashboard_today']['Row'];
export type VendorNotificationRow = Database['public']['Views']['vendor_notifications']['Row'];
export type VendorAttendanceRow = Database['public']['Tables']['vendor_attendance_events']['Row'];

/** `vendor_dashboard_today.last_attendance` (jsonb) and `vendor_set_open().event`. */
export interface LastAttendance {
  id: string;
  action: 'open' | 'close';
  note: string | null;
  source: 'vendor' | 'admin' | 'system';
  actor_id: string | null;
  actor_name: string | null;
  created_at: string;
}

export function parseLastAttendance(raw: unknown): LastAttendance | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.created_at !== 'string') return null;
  return {
    id: r.id,
    action: r.action === 'close' ? 'close' : 'open',
    note: typeof r.note === 'string' ? r.note : null,
    source: r.source === 'admin' || r.source === 'system' ? r.source : 'vendor',
    actor_id: typeof r.actor_id === 'string' ? r.actor_id : null,
    actor_name: typeof r.actor_name === 'string' ? r.actor_name : null,
    created_at: r.created_at,
  };
}

/** `vendor_set_open` → jsonb. */
export interface SetOpenResult {
  vendor_id: string;
  status: 'open' | 'closed';
  is_open: boolean;
  changed: boolean;
  event: LastAttendance | null;
}

export function parseSetOpenResult(raw: unknown): SetOpenResult {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    vendor_id: String(r.vendor_id ?? ''),
    status: r.status === 'open' ? 'open' : 'closed',
    is_open: r.is_open === true,
    changed: r.changed !== false,
    event: parseLastAttendance(r.event),
  };
}

// ---------------------------------------------------------------------------
// Contract RPCs not generated yet (Obi's batch 2)
// ---------------------------------------------------------------------------

export interface PendingRpcMap {
  vendor_entitlements: {
    args: { _vendor_id?: string | null };
    returns: Json;
  };
}

export type PendingRpcName = keyof PendingRpcMap;

type LooseRpc = (
  fn: string,
  args?: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: PostgrestLike | null }>;

/** Call a contract RPC that `Database` does not know yet. Throws the PostgREST error. */
export async function vendorRpc<N extends PendingRpcName>(
  sb: AnyClient,
  name: N,
  args: PendingRpcMap[N]['args'],
): Promise<PendingRpcMap[N]['returns']> {
  const rpc = sb.rpc.bind(sb) as unknown as LooseRpc;
  const { data, error } = await rpc(name, args as Record<string, unknown>);
  if (error) throw error;
  return data as PendingRpcMap[N]['returns'];
}

/** PostgREST "relation/function does not exist" — the migration is not on main yet. */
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
