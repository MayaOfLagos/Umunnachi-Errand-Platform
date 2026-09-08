/**
 * The signed-in vendor, resolved once per request (React `cache`) and shared by
 * the root layout (preferences on <html>), the (vendor) layout (shell context)
 * and `vendorAction` (ownership + entitlements). Server only.
 *
 * Reads: `vendor_store` (the owner's stall, one row) and `profiles`; the shell's
 * counts come from `vendor_dashboard_today` via `getShellStats()`.
 */
import 'server-only';

import { cache } from 'react';
import { createServerClient, getUser } from '@errand/api-client/server';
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
import {
  isMissingRelation,
  parseLastAttendance,
  vendorRpc,
  type LastAttendance,
  type VendorStoreRow,
} from '@/lib/rpc';

export type VendorClient = Awaited<ReturnType<typeof createServerClient>>;
export type VendorStatus = NonNullable<VendorStoreRow['status']>;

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
  /** What the shell shows: `vendors.display_name` (mirrors preferences) or the name. */
  displayName: string;
  slug: string;
  status: VendorStatus;
  isOpen: boolean;
  isVerified: boolean;
  category: string;
  tagline: string | null;
  phone: string | null;
  marketName: string | null;
  /** Resolved URL for the vendor's logo (`logo_path` → storage, else `logo_url`). */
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

export function resolveLogoUrl(
  sb: VendorClient,
  logoPath: string | null | undefined,
  logoUrl: string | null | undefined,
): string | null {
  if (logoPath) return sb.storage.from(MEDIA_BUCKET).getPublicUrl(logoPath).data.publicUrl;
  return logoUrl ?? null;
}

function summarise(row: VendorStoreRow, prefs: VendorPreferences, sb: VendorClient): VendorSummary {
  const name = row.name ?? 'Your stall';
  return {
    id: row.id ?? '',
    name,
    displayName: row.display_name ?? prefs.shop_display_name ?? name,
    slug: row.slug ?? '',
    status: row.status ?? 'closed',
    isOpen: row.is_open ?? row.status === 'open',
    isVerified: row.is_verified ?? false,
    category: row.category ?? 'food',
    tagline: row.tagline,
    phone: normalizePhone(row.phone),
    marketName: row.market_name,
    logoUrl: resolveLogoUrl(sb, row.logo_path ?? prefs.logo_path, row.logo_url),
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
        console.warn(
          '[entitlements] vendor_entitlements RPC not deployed — treating every feature as on.',
        );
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

  const [{ data: profile }, { data: store }] = await Promise.all([
    sb.from('profiles').select('display_name, phone').eq('id', user.id).maybeSingle(),
    sb.from('vendor_store').select('*').eq('owner_id', user.id).limit(1).maybeSingle(),
  ]);

  const prefs = parsePreferences(store?.preferences);
  const vendor = store?.id ? summarise(store, prefs, sb) : null;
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

export interface ShellStats {
  pendingOrders: number;
  unreadNotifications: number;
  lastAttendance: LastAttendance | null;
  marketDay: string | null;
}

/** The chrome's numbers, from `vendor_dashboard_today`. Zeros when the view is unavailable. */
export const getShellStats = cache(async (vendorId: string): Promise<ShellStats> => {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('vendor_dashboard_today')
    .select('pending_count, unread_notifications, last_attendance, market_day')
    .eq('vendor_id', vendorId)
    .limit(1)
    .maybeSingle();
  if (error || !data) {
    return { pendingOrders: 0, unreadNotifications: 0, lastAttendance: null, marketDay: null };
  }
  return {
    pendingOrders: data.pending_count ?? 0,
    unreadNotifications: data.unread_notifications ?? 0,
    lastAttendance: parseLastAttendance(data.last_attendance),
    marketDay: data.market_day,
  };
});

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
