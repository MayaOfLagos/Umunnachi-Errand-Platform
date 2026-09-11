/**
 * Label/tone vocabularies for the vendor billing + KYC surfaces (Account, Billing, KYC,
 * Logs tabs and `/plans`, `/kyc`, `/onboarding-config`). Kept local to `vendor-admin`
 * rather than in the shared `lib/status.ts` registry (owned by the supervisor) — these
 * render with `<StatusBadge tone={...}>{label}</StatusBadge>`, not `kind=`.
 */
import type { StatusTone } from '@/lib/status';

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

/**
 * Runner plans gate a different set (`billing.runner_feature_keys`,
 * 20260911000004). `trips`, `instant_payout` and `surge_access` exist only here;
 * `orders`, `menu`, `inventory`, `branding` and `featured_listing` only on the
 * vendor side. There is no `support` key in either list, deliberately: support
 * is never withheld from anybody.
 */
export const RUNNER_FEATURE_KEYS = [
  'trips',
  'wallet',
  'payouts',
  'ratings',
  'notifications',
  'analytics',
  'instant_payout',
  'priority_dispatch',
  'surge_access',
] as const;

export type PlanAudience = 'vendor' | 'runner';

/** The keys one audience's plans may list. Mirrors `billing__feature_keys(audience)`. */
export function featureKeysFor(audience: PlanAudience | null | undefined): readonly string[] {
  return audience === 'runner' ? RUNNER_FEATURE_KEYS : FEATURE_KEYS;
}

/**
 * Features a rider keeps at every tier, whatever a plan says
 * (`runner__never_gated()`). Shown as "always on" rather than as something to
 * tick, because ticking it off does nothing.
 */
export const RUNNER_NEVER_GATED: readonly string[] = [
  'trips',
  'wallet',
  'payouts',
  'ratings',
  'notifications',
];

export const FEATURE_LABELS: Record<string, string> = {
  orders: 'Orders',
  menu: 'Menu',
  inventory: 'Inventory',
  wallet: 'Wallet',
  payouts: 'Payouts',
  ratings: 'Ratings',
  analytics: 'Analytics',
  branding: 'Branding',
  notifications: 'Notifications',
  priority_dispatch: 'Priority dispatch',
  featured_listing: 'Featured listing',
  trips: 'Trip history',
  instant_payout: 'Instant payout',
  surge_access: 'Surge trips',
};

export const PLAN_AUDIENCE_LABELS: Record<string, string> = {
  vendor: 'Vendor',
  runner: 'Runner',
};

export function featureLabel(key: string): string {
  return FEATURE_LABELS[key] ?? key;
}

/** Why a feature reads as locked (`vendor__feature_reason` / `vendor_entitlements.reasons`). */
export const FEATURE_REASON_LABELS: Record<string, string> = {
  onboarding: 'KYC not approved',
  plan: 'Not in current plan',
  lapsed: 'Subscription lapsed',
  admin: 'Switched off by an admin',
};

export function featureReasonLabel(reason: string | null | undefined): string {
  if (!reason) return '—';
  return FEATURE_REASON_LABELS[reason] ?? reason;
}

// ---------------------------------------------------------------------------
// KYC status (`kyc_status` enum)
// ---------------------------------------------------------------------------

export const KYC_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  not_started: { label: 'Not started', tone: 'secondary' },
  in_progress: { label: 'In progress', tone: 'outline' },
  submitted: { label: 'Submitted', tone: 'warning' },
  changes_requested: { label: 'Changes requested', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'destructive' },
};

export function kycStatusMeta(status: string | null | undefined) {
  if (!status) return { label: 'Unknown', tone: 'secondary' as StatusTone };
  return KYC_STATUS_META[status] ?? { label: status, tone: 'secondary' as StatusTone };
}

// ---------------------------------------------------------------------------
// Billing status (resolved `status` from `admin_vendor_billing` / `sub_status` enum)
// ---------------------------------------------------------------------------

export const BILLING_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  none: { label: 'No subscription', tone: 'secondary' },
  trialing: { label: 'Trialing', tone: 'outline' },
  active: { label: 'Active', tone: 'success' },
  past_due: { label: 'Past due', tone: 'warning' },
  suspended: { label: 'Suspended', tone: 'destructive' },
  cancelled: { label: 'Cancelled', tone: 'secondary' },
  expired: { label: 'Expired', tone: 'destructive' },
};

export function billingStatusMeta(status: string | null | undefined) {
  if (!status) return { label: 'None', tone: 'secondary' as StatusTone };
  return BILLING_STATUS_META[status] ?? { label: status, tone: 'secondary' as StatusTone };
}

// ---------------------------------------------------------------------------
// Billing mode (`vendor_billing_overrides.mode` / resolved `admin_vendor_billing.mode`)
// ---------------------------------------------------------------------------

export const BILLING_MODE_LABELS: Record<string, string> = {
  platform_pct: 'Platform percentage',
  subscription: 'Subscription plan',
  custom_pct: 'Custom fee %',
  exempt: 'Exempt (0% fee)',
};

export function billingModeLabel(mode: string | null | undefined): string {
  if (!mode) return '—';
  return BILLING_MODE_LABELS[mode] ?? mode;
}

/** Where the resolved fee percentage came from (`admin_vendor_billing.fee_source`). */
export const FEE_SOURCE_LABELS: Record<string, string> = {
  exempt: 'Exempt override',
  override: 'Custom % override',
  plan: 'Subscription plan',
  vendor: "Vendor's own commission",
  platform: 'Platform default',
};

export function feeSourceLabel(source: string | null | undefined): string {
  if (!source) return '—';
  return FEE_SOURCE_LABELS[source] ?? source;
}

export const KYC_FIELD_TYPE_LABELS: Record<string, string> = {
  text: 'Short text',
  textarea: 'Long text',
  number: 'Number',
  phone: 'Phone number',
  date: 'Date',
  select: 'Select (one of a list)',
  file: 'File upload',
  checkbox: 'Checkbox (yes/no)',
};

export const KYC_FIELD_TYPES = Object.keys(KYC_FIELD_TYPE_LABELS) as Array<
  keyof typeof KYC_FIELD_TYPE_LABELS
>;
