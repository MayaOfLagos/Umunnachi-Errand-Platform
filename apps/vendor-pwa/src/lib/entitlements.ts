/**
 * Feature gating vocabulary (contract §Billing) — client-safe types and helpers.
 * The server side (`getEntitlements`, `requireFeature`) lives in `lib/vendor.ts`.
 */
import type { SupportLinks } from '@/lib/support';

export const FEATURE_KEYS = [
  'orders',
  'menu',
  'inventory',
  'wallet',
  'payouts',
  'ratings',
  'analytics',
  'branding',
  'notifications',
  'priority_dispatch',
  'featured_listing',
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];

export type LockReason = 'onboarding' | 'plan' | 'lapsed' | 'admin';

export type BillingMode = 'platform_pct' | 'subscription' | 'custom_pct' | 'exempt';

export type SubscriptionStatus =
  'trialing' | 'active' | 'past_due' | 'suspended' | 'cancelled' | 'expired' | 'none';

/** Shape of `vendor_entitlements()` (jsonb). */
export interface Entitlements {
  vendor_id: string;
  onboarding_complete: boolean;
  mode: BillingMode;
  plan: { code: string; name: string } | null;
  status: SubscriptionStatus;
  period_end: string | null;
  lapsed: boolean;
  fee_pct: number | null;
  features: Record<FeatureKey, boolean>;
  reasons: Partial<Record<FeatureKey, LockReason>>;
}

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  orders: 'Orders',
  menu: 'Menu',
  inventory: 'Inventory',
  wallet: 'Wallet',
  payouts: 'Payouts',
  ratings: 'Ratings',
  analytics: 'Charts and insights',
  branding: 'Branding',
  notifications: 'Notifications',
  priority_dispatch: 'Priority dispatch',
  featured_listing: 'Featured listing',
};

/** Everything on — used only while the RPC is missing (dev) or for the kit demo. */
export function permissiveEntitlements(vendorId: string): Entitlements {
  const features = Object.fromEntries(FEATURE_KEYS.map((k) => [k, true])) as Record<
    FeatureKey,
    boolean
  >;
  return {
    vendor_id: vendorId,
    onboarding_complete: true,
    mode: 'platform_pct',
    plan: null,
    status: 'none',
    period_end: null,
    lapsed: false,
    fee_pct: null,
    features,
    reasons: {},
  };
}

/** Tolerant parse of the RPC's jsonb; missing keys become locked, not thrown. */
export function parseEntitlements(raw: unknown, vendorId: string): Entitlements {
  if (typeof raw !== 'object' || raw === null) return permissiveEntitlements(vendorId);
  const r = raw as Record<string, unknown>;
  const rf = (typeof r.features === 'object' && r.features) || {};
  const rr = (typeof r.reasons === 'object' && r.reasons) || {};
  const features = Object.fromEntries(
    FEATURE_KEYS.map((k) => [k, (rf as Record<string, unknown>)[k] === true]),
  ) as Record<FeatureKey, boolean>;
  const reasons: Partial<Record<FeatureKey, LockReason>> = {};
  for (const k of FEATURE_KEYS) {
    const v = (rr as Record<string, unknown>)[k];
    if (v === 'onboarding' || v === 'plan' || v === 'lapsed' || v === 'admin') reasons[k] = v;
  }
  const plan =
    typeof r.plan === 'object' && r.plan !== null
      ? {
          code: String((r.plan as Record<string, unknown>).code ?? ''),
          name: String((r.plan as Record<string, unknown>).name ?? ''),
        }
      : null;
  return {
    vendor_id: typeof r.vendor_id === 'string' ? r.vendor_id : vendorId,
    onboarding_complete: r.onboarding_complete === true,
    mode: (r.mode as BillingMode) ?? 'platform_pct',
    plan,
    status: (r.status as SubscriptionStatus) ?? 'none',
    period_end: typeof r.period_end === 'string' ? r.period_end : null,
    lapsed: r.lapsed === true,
    fee_pct: typeof r.fee_pct === 'number' ? r.fee_pct : null,
    features,
    reasons,
  };
}

export function hasFeature(ent: Entitlements | null | undefined, feature: FeatureKey): boolean {
  return ent?.features[feature] === true;
}

export function lockReason(
  ent: Entitlements | null | undefined,
  feature: FeatureKey,
): LockReason | null {
  if (!ent) return null;
  if (ent.features[feature]) return null;
  return ent.reasons[feature] ?? (ent.onboarding_complete ? 'plan' : 'onboarding');
}

/** The one-line lock sentence — for an action's error and a translated raise. */
export function lockTitle(reason: LockReason, feature: FeatureKey): string {
  const label = FEATURE_LABELS[feature];
  switch (reason) {
    case 'onboarding':
      return `${label} unlocks after onboarding`;
    case 'plan':
      return `${label} is not in your plan`;
    case 'lapsed':
      return 'Your subscription has lapsed';
    case 'admin':
      return `${label} is switched off for your stall`;
  }
}

export interface LockAction {
  label: string;
  href: string;
  /** A `wa.me` or `tel:` link rather than a route in this app. */
  external: boolean;
}

/**
 * Copy for the locked state and the way back, per reason.
 *
 * Pure: the `admin` reason's way back is Errand support, and the caller passes the
 * channels in (`getSupportLinks` on the server, the shell context on the client)
 * rather than this function fetching them. WhatsApp first, the phone line when that
 * is all ops have set, and no action at all when neither is — never a made-up address.
 */
export function lockCopy(
  reason: LockReason,
  feature: FeatureKey,
  support: SupportLinks | null,
): { title: string; description: string; action: LockAction | null } {
  const label = FEATURE_LABELS[feature];
  const title = lockTitle(reason, feature);
  switch (reason) {
    case 'onboarding':
      return {
        title,
        description:
          'Finish the Know-Your-Vendor steps and we will review your stall. Most reviews take a day.',
        action: { label: 'Complete onboarding', href: '/onboarding', external: false },
      };
    case 'plan':
      return {
        title,
        description: 'Move to a plan that includes it and it switches on straight away.',
        action: { label: 'See plans', href: '/billing', external: false },
      };
    case 'lapsed':
      return {
        title,
        description: `${label} is paused until your subscription is renewed. Nothing has been deleted.`,
        action: { label: 'Renew subscription', href: '/billing', external: false },
      };
    case 'admin':
      return {
        title,
        description:
          'Errand support turned this off. Ask them why, or what to change to get it back.',
        action: support?.whatsapp
          ? { label: 'WhatsApp support', href: support.whatsapp, external: true }
          : support?.tel
            ? { label: 'Call support', href: support.tel, external: true }
            : null,
      };
  }
}
