import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';

export type RunnerDirectoryRow = Database['public']['Views']['admin_runner_directory']['Row'];

export interface LoadRunnerResult {
  row: RunnerDirectoryRow | null;
  error: string | null;
}

export async function loadRunner(id: string): Promise<LoadRunnerResult> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_runner_directory')
      .select('*')
      .eq('user_id', id)
      .maybeSingle();
    if (error) throw error;
    return { row: (data as RunnerDirectoryRow | null) ?? null, error: null };
  } catch (e) {
    return { row: null, error: e instanceof Error ? e.message : "Couldn't load this runner." };
  }
}

// ---------------------------------------------------------------------------
// Trips tab
// ---------------------------------------------------------------------------

export type RunnerTripRow = Database['public']['Views']['runner_trips']['Row'];

export async function loadRunnerTrips(id: string): Promise<RunnerTripRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('runner_trips')
    .select('*')
    .eq('runner_id', id)
    .order('happened_at', { ascending: false })
    .limit(200);
  if (error) return [];
  return (data ?? []) as RunnerTripRow[];
}

// ---------------------------------------------------------------------------
// Wallet tab
// ---------------------------------------------------------------------------

export type RunnerWalletSummaryRow = Database['public']['Views']['runner_wallet_summary']['Row'];

export async function loadRunnerWalletSummary(id: string): Promise<RunnerWalletSummaryRow | null> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('runner_wallet_summary')
    .select('*')
    .eq('runner_id', id)
    .maybeSingle();
  if (error) return null;
  return (data as RunnerWalletSummaryRow | null) ?? null;
}

export type RunnerWalletLedgerRow = Database['public']['Views']['runner_wallet_ledger']['Row'];

export async function loadRunnerWalletLedger(id: string): Promise<RunnerWalletLedgerRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('runner_wallet_ledger')
    .select('*')
    .eq('runner_id', id)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) return [];
  return (data ?? []) as RunnerWalletLedgerRow[];
}

export type RunnerWalletReconRow = Database['public']['Views']['admin_wallet_recon']['Row'];

/** Balance-vs-ledger drift for this one wallet — the same row `/wallet-recon` lists. */
export async function loadRunnerWalletRecon(id: string): Promise<RunnerWalletReconRow | null> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_wallet_recon')
    .select('*')
    .eq('user_id', id)
    .maybeSingle();
  if (error) return null;
  return (data as RunnerWalletReconRow | null) ?? null;
}

export interface RunnerBankAccountRow {
  id: string;
  bank_name: string | null;
  account_last4: string | null;
  account_name: string | null;
  verified: boolean;
  is_default: boolean;
  created_at: string;
}

export async function loadRunnerBankAccounts(id: string): Promise<RunnerBankAccountRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('runner_bank_accounts')
    .select('id, bank_name, account_last4, account_name, verified, is_default, created_at')
    .eq('runner_id', id)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as RunnerBankAccountRow[];
}

// ---------------------------------------------------------------------------
// Payouts tab — the same `admin_payouts` view /payouts uses, filtered to this runner.
// ---------------------------------------------------------------------------

export type RunnerPayoutRow = Database['public']['Views']['admin_payouts']['Row'];

export async function loadRunnerPayouts(id: string): Promise<RunnerPayoutRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_payouts')
    .select('*')
    .eq('user_id', id)
    .order('requested_at', { ascending: false })
    .limit(50);
  if (error) return [];
  return (data ?? []) as RunnerPayoutRow[];
}

// ---------------------------------------------------------------------------
// KYC tab
// ---------------------------------------------------------------------------

export type RunnerKycQueueRow = Database['public']['Views']['admin_runner_kyc_queue']['Row'];

export async function loadRunnerKycSummary(id: string): Promise<RunnerKycQueueRow | null> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_runner_kyc_queue')
    .select('*')
    .eq('subject', 'runner')
    .eq('subject_id', id)
    .maybeSingle();
  if (error) return null;
  return (data as RunnerKycQueueRow | null) ?? null;
}

export type RunnerKycAnswerRow = Database['public']['Views']['admin_runner_kyc_answers']['Row'];

export async function loadRunnerKycAnswers(id: string): Promise<RunnerKycAnswerRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_runner_kyc_answers')
    .select('*')
    .eq('runner_id', id)
    .order('sort_order', { ascending: true });
  if (error) return [];
  return (data ?? []) as RunnerKycAnswerRow[];
}

// ---------------------------------------------------------------------------
// Logs tab
// ---------------------------------------------------------------------------

export interface RunnerAuditLogRow {
  id: string;
  action: string | null;
  entity_type: string | null;
  entity_id: string | null;
  meta: Database['public']['Tables']['runner_audit_log']['Row']['meta'];
  ip: string | null;
  user_agent: string | null;
  created_at: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_phone: string | null;
  /** No dedicated admin view joins this like `admin_vendor_audit_log` does, so it is inferred
   * here: null actor = a cron/system action, the runner's own id = the rider, anything else an
   * admin (the only other actor `runner_audit_log_admin_read` lets through). */
  actor_role: 'system' | 'rider' | 'admin';
}

/**
 * `runner_audit_log` has no `admin_*` wrapper view (unlike vendor's `admin_vendor_audit_log`) —
 * the admin-read RLS policy on the table itself is enough, so this reads it directly with an
 * embedded `profiles` join for the actor's name/phone, same pattern as the ratings queries.
 */
export async function loadRunnerAuditLog(id: string): Promise<RunnerAuditLogRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('runner_audit_log')
    .select(
      'id, action, entity_type, entity_id, meta, user_agent, created_at, actor_id, actor:profiles!runner_audit_log_actor_id_fkey(display_name, phone)',
    )
    .eq('runner_id', id)
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) return [];
  return (data ?? []).map((r) => {
    const actor = r.actor as { display_name: string | null; phone: string | null } | null;
    return {
      id: r.id,
      action: r.action,
      entity_type: r.entity_type,
      entity_id: r.entity_id,
      meta: r.meta,
      // `runner_audit_log.ip` is a Postgres `inet`, which supabase-js types as `unknown` when
      // selected raw — not worth fighting for a column the Logs sheet shows only as a courtesy.
      ip: null,
      user_agent: r.user_agent,
      created_at: r.created_at,
      actor_id: r.actor_id,
      actor_name: actor?.display_name ?? null,
      actor_phone: actor?.phone ?? null,
      actor_role: r.actor_id == null ? 'system' : r.actor_id === id ? 'rider' : 'admin',
    };
  });
}
