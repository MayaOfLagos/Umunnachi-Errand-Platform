/**
 * The signed-in vendor, resolved once per request (React `cache`) and shared by
 * the root layout (preferences on <html>), the (vendor) layout (shell context)
 * and `vendorAction` (ownership + entitlements). Server only.
 */
import 'server-only';

import { cache } from 'react';
import { createServerClient, getUser } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import {
  hasFeature,
  lockCopy,
  lockReason,
  parseEntitlements,
  permissiveEntitlements,
  type Entitlements,
  type FeatureKey,
  type LockReason,
} from '@/lib/entitlements';
import { normalizePhone } from '@/lib/format';
import { parsePreferences, type VendorPreferences } from '@/lib/preferences';
import { fromView, isMissingRelation, vendorRpc, type VendorAttendanceEvent } from '@/lib/rpc';

export type VendorClient = Awaited<ReturnType<typeof createServerClient>>;
type VendorRow = Database['public']['Tables']['vendors']['Row'];
export type VendorStatus = Database['public']['Enums']['vendor_status'];

export interface VendorUser {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
}

export interface VendorSummary {
  id: string;
  /** Registered stall name. */
  name: string;
  /** What the shell shows: `preferences.shop_display_name` or the name. */
  displayName: string;
  slug: string;
  status: VendorStatus;
  isOpen: boolean;
  isVerified: boolean;
  category: string;
  tagline: string | null;
  phone: string | null;
  /** Resolved URL for the vendor's logo (preferences.logo_path → storage, else `logo_url`). */
  logoUrl: string | null;
}

export interface VendorContext {
  user: VendorUser;
  /** Null when the signed-in user owns no vendor row yet. */
  vendor: VendorSummary | null;
  prefs: VendorPreferences;
  entitlements: Entitlements | null;
}

const MEDIA_BUCKET = 'vendor-media';

function summarise(row: VendorRow, prefs: VendorPreferences, sb: VendorClient): VendorSummary {
  const logoUrl = prefs.logo_path
    ? sb.storage.from(MEDIA_BUCKET).getPublicUrl(prefs.logo_path).data.publicUrl
    : row.logo_url;
  return {
    id: row.id,
    name: row.name,
    displayName: prefs.shop_display_name ?? row.name,
    slug: row.slug,
    status: row.status,
    isOpen: row.status === 'open',
    isVerified: row.is_verified,
    category: row.category,
    tagline: row.tagline,
    phone: row.phone,
    logoUrl,
  };
}

/** Entitlements for a vendor, cached per request. Permissive while the RPC is not deployed. */
export const getEntitlementsFor = cache(async (vendorId: string): Promise<Entitlements> => {
  const sb = await createServerClient();
  try {
    const raw = await vendorRpc(sb, 'vendor_entitlements', { _vendor_id: vendorId });
    return parseEntitlements(raw, vendorId);
  } catch (e) {
    if (isMissingRelation(e as { message: string; code?: string })) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn('[entitlements] vendor_entitlements RPC not deployed — treating every feature as on.');
      }
      return permissiveEntitlements(vendorId);
    }
    throw e;
  }
});

/** The whole shell context, or null when signed out. One query set per request. */
export const getVendorContext = cache(async (): Promise<VendorContext | null> => {
  const user = await getUser();
  if (!user) return null;
  const sb = await createServerClient();

  const [{ data: profile }, { data: row }] = await Promise.all([
    sb.from('profiles').select('display_name, phone').eq('id', user.id).maybeSingle(),
    sb.from('vendors').select('*').eq('owner_id', user.id).maybeSingle(),
  ]);

  // `preferences` / `display_name` arrive with Obi's migration; read them loosely until typed.
  const loose = (row ?? null) as (VendorRow & { preferences?: unknown }) | null;
  const prefs = parsePreferences(loose?.preferences);

  const vendor = loose ? summarise(loose, prefs, sb) : null;
  const entitlements = vendor ? await getEntitlementsFor(vendor.id) : null;

  return {
    user: {
      id: user.id,
      name:
        profile?.display_name ??
        (user.user_metadata?.display_name as string | undefined) ??
        'Vendor',
      phone: normalizePhone(profile?.phone ?? user.phone ?? null),
      email: user.email ?? null,
    },
    vendor,
    prefs,
    entitlements,
  };
});

/** Preferences alone (root layout) — defaults when signed out. */
export async function getVendorPreferences(): Promise<VendorPreferences> {
  const ctx = await getVendorContext();
  return ctx?.prefs ?? parsePreferences(null);
}

/** Orders waiting for the vendor's answer — the sidebar count. */
export const getPendingOrderCount = cache(async (vendorId: string): Promise<number> => {
  const sb = await createServerClient();
  const { count, error } = await sb
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('vendor_id', vendorId)
    .eq('status', 'vendor_pending');
  if (error) return 0;
  return count ?? 0;
});

/** Last open/close for the stall-control tooltip. Null until the table exists. */
export const getLastAttendance = cache(
  async (vendorId: string): Promise<(VendorAttendanceEvent & { actor_name: string | null }) | null> => {
    const sb = await createServerClient();
    const { data, error } = await fromView<VendorAttendanceEvent>(sb, 'vendor_attendance_events')
      .select('*')
      .eq('vendor_id', vendorId)
      .order('created_at', { ascending: false })
      .limit(1);
    if (error || !data?.[0]) return null;
    const ev = data[0];
    let actor_name: string | null = null;
    if (ev.actor_id) {
      const { data: p } = await sb
        .from('profiles')
        .select('display_name')
        .eq('id', ev.actor_id)
        .maybeSingle();
      actor_name = p?.display_name ?? null;
    }
    return { ...ev, actor_name };
  },
);

// ---------------------------------------------------------------------------
// Gating on the server
// ---------------------------------------------------------------------------

export class FeatureLockedError extends Error {
  readonly feature: FeatureKey;
  readonly reason: LockReason;
  constructor(feature: FeatureKey, reason: LockReason) {
    super(lockCopy(reason, feature).title);
    this.name = 'FeatureLockedError';
    this.feature = feature;
    this.reason = reason;
  }
}

/** For pages: `{ reason }` when locked, null when allowed (or when signed out). */
export async function featureLock(feature: FeatureKey): Promise<{ reason: LockReason } | null> {
  const ctx = await getVendorContext();
  if (!ctx?.vendor) return null;
  const reason = lockReason(ctx.entitlements, feature);
  return reason ? { reason } : null;
}

/** For loaders and actions: throws `FeatureLockedError` when the vendor lacks `feature`. */
export async function requireFeature(feature: FeatureKey): Promise<Entitlements> {
  const ctx = await getVendorContext();
  if (!ctx?.vendor || !ctx.entitlements) {
    throw new FeatureLockedError(feature, 'onboarding');
  }
  if (!hasFeature(ctx.entitlements, feature)) {
    throw new FeatureLockedError(feature, lockReason(ctx.entitlements, feature) ?? 'plan');
  }
  return ctx.entitlements;
}
