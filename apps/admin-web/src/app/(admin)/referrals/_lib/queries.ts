import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { compareByRegistryOrder, isSecretShapedKey } from '@/components/settings/key-meta';
import type { SettingRow } from '@/components/settings/types';
import { facet, facetOne, toRange, type TableSearchParams } from '@/lib/table-search-params';

export type ReferralRow = Database['public']['Views']['admin_referrals']['Row'];
type ReferralStatus = Database['public']['Enums']['referral_status'];

export interface LoadReferralsResult {
  rows: ReferralRow[];
  total: number;
  error: string | null;
}

const SORTABLE_COLUMNS = new Set(['created_at', 'status', 'reward_status', 'code', 'reward_kobo']);
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export async function loadReferrals(params: TableSearchParams): Promise<LoadReferralsResult> {
  try {
    const sb = await createServerClient();
    const { from, to } = toRange(params.page, params.size);

    let query = sb.from('admin_referrals').select('*', { count: 'exact' });

    const search = params.q.trim();
    if (search) {
      const safe = search.replace(/[%,()]/g, ' ').trim();
      if (safe) {
        query = query.or(
          `referrer_name.ilike.%${safe}%,referrer_phone.ilike.%${safe}%,invitee_name.ilike.%${safe}%,invitee_phone.ilike.%${safe}%,code.ilike.%${safe}%`,
        );
      }
    }

    const statuses = facet(params, 'status');
    if (statuses.length) query = query.in('status', statuses as ReferralStatus[]);

    const rewardStatuses = facet(params, 'reward_status');
    if (rewardStatuses.length) query = query.in('reward_status', rewardStatuses);

    const flagged = facetOne(params, 'flagged');
    if (flagged === 'true') query = query.eq('is_flagged', true);
    else if (flagged === 'false') query = query.eq('is_flagged', false);

    const dateFrom = facetOne(params, 'from');
    if (dateFrom) query = query.gte('created_at', `${dateFrom}T00:00:00.000Z`);
    const dateTo = facetOne(params, 'to');
    if (dateTo) query = query.lte('created_at', `${dateTo}T23:59:59.999Z`);

    const sortColumn =
      params.sort && SORTABLE_COLUMNS.has(params.sort) ? params.sort : 'created_at';
    query = query.order(sortColumn, { ascending: params.dir === 'asc' }).range(from, to);

    const { data, count, error } = await query;
    if (error) throw error;
    return { rows: (data ?? []) as ReferralRow[], total: count ?? 0, error: null };
  } catch (e) {
    return {
      rows: [],
      total: 0,
      error: e instanceof Error ? e.message : "Couldn't load referrals.",
    };
  }
}

/**
 * Every `referral.*` setting, for the programme card at the top of the page.
 *
 * The whole programme is set up in one place (owner decision 2), and that place
 * is these rows — the same rows Settings → Referrals lists, read through the
 * same view and edited through the same dialog, so the two screens can never
 * disagree about what the programme is.
 */
export async function loadReferralSettings(): Promise<{
  rows: SettingRow[];
  error: string | null;
}> {
  try {
    const sb = await createServerClient();
    const { data, error } = await sb
      .from('admin_settings_with_pending')
      .select('*')
      .like('key', 'referral.%')
      .order('key', { ascending: true });
    if (error) return { rows: [], error: error.message };
    const rows = (data ?? []).filter(
      (r): r is SettingRow => Boolean(r.key) && !isSecretShapedKey(r.key ?? ''),
    );
    return { rows: rows.sort(compareByRegistryOrder), error: null };
  } catch (e) {
    return {
      rows: [],
      error: e instanceof Error ? e.message : "Couldn't load the referral settings.",
    };
  }
}

export interface ReferralSummary {
  /** New referrals started in the last 30 days. */
  referrals30d: number;
  /** All-time count of referrals that converted (status = 'credited'). */
  converted: number;
  /** All-time total actually paid out to referrers. */
  rewardsPaidKobo: number;
  /** Currently flagged for review — not time-scoped, this is a work queue. */
  flagged: number;
}

const EMPTY_SUMMARY: ReferralSummary = {
  referrals30d: 0,
  converted: 0,
  rewardsPaidKobo: 0,
  flagged: 0,
};

/** Cards above the table: 30-day volume, then all-time conversion/payout totals and the current flagged queue. */
export async function loadReferralSummary(): Promise<ReferralSummary> {
  try {
    const sb = await createServerClient();
    const cutoff = new Date(Date.now() - THIRTY_DAYS_MS).toISOString();

    const [total30dRes, convertedRes, flaggedRes, paidRes] = await Promise.all([
      sb
        .from('admin_referrals')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', cutoff),
      sb
        .from('admin_referrals')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'credited'),
      sb.from('admin_referrals').select('*', { count: 'exact', head: true }).eq('is_flagged', true),
      // `paid_kobo` is both sides from the wallet rows, so this counts the
      // welcome bonuses paid on referrals whose referrer was over the cap —
      // `reward_status = 'paid'` alone would miss them, and `reward_kobo` is the
      // referrer's share only (K1).
      sb.from('admin_referrals').select('paid_kobo').not('rewarded_at', 'is', null),
    ]);

    if (total30dRes.error) throw total30dRes.error;
    if (convertedRes.error) throw convertedRes.error;
    if (flaggedRes.error) throw flaggedRes.error;
    if (paidRes.error) throw paidRes.error;

    const rewardsPaidKobo = (paidRes.data ?? []).reduce((sum, r) => sum + (r.paid_kobo ?? 0), 0);

    return {
      referrals30d: total30dRes.count ?? 0,
      converted: convertedRes.count ?? 0,
      rewardsPaidKobo,
      flagged: flaggedRes.count ?? 0,
    };
  } catch {
    return EMPTY_SUMMARY;
  }
}

/** Chain view for the row Sheet: who referred the referrer, and who the invitee referred. */
export async function loadReferralChain(
  referrerId: string | null,
  inviteeId: string | null,
): Promise<{ referrerWasReferredBy: ReferralRow | null; inviteeHasReferred: ReferralRow[] }> {
  try {
    const sb = await createServerClient();
    const [upstreamRes, downstreamRes] = await Promise.all([
      referrerId
        ? sb.from('admin_referrals').select('*').eq('invitee_id', referrerId).limit(1).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      inviteeId
        ? sb
            .from('admin_referrals')
            .select('*')
            .eq('referrer_id', inviteeId)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);
    return {
      referrerWasReferredBy: (upstreamRes.data as ReferralRow | null) ?? null,
      inviteeHasReferred: (downstreamRes.data as ReferralRow[] | null) ?? [],
    };
  } catch {
    return { referrerWasReferredBy: null, inviteeHasReferred: [] };
  }
}
