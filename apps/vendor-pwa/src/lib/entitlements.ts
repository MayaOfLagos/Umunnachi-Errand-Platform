/**
 * Feature gating vocabulary (contract §Billing) — client-safe types and helpers.
 * The server side (`getEntitlements`, `requireFeature`) lives in `lib/vendor.ts`.
 */
import type { SupportLinks } from '@/lib/support';

/**
 * The features this app has a screen or an action for — a code fact, not a
 * business decision. WHAT MAY BE SOLD is `billing.vendor_feature_keys`, which
 * the shell reads and publishes as `platform.featureKeys` (W4); what a lapse
 * withholds is `billing.locked_features_when_lapsed`. Nothing in this app
 * decides either of those any more.
 */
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
 * Why a feature is locked. The first four come from `vendor_entitlements()`;
 * `unavailable` never does. The app sets it when the RPC could not be read at all
 * (`lockedEntitlements`), so the stall is not told a false reason such as "not in
 * your plan" during a deploy.
 */
export type LockReason = 'onboarding' | 'plan' | 'lapsed' | 'admin' | 'unavailable';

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

export const FEATURE_DESCRIPTIONS: Partial<Record<FeatureKey, string>> = {
  priority_dispatch:
    'Prepared orders reach nearby riders faster. Never ranks your stall higher in customer search or browse (ADR-004).',
};

export function featureDescription(key: string): string | null {
  return FEATURE_DESCRIPTIONS[key as FeatureKey] ?? null;
}

/**
 * Everything on, for development while the RPC is missing and for the `/kit` demo.
 * Never returned in production (F8): `resolveEntitlements` uses `lockedEntitlements`.
 */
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

/**
 * What production shows while `vendor_entitlements()` cannot be read (F8): every
 * feature locked with the reason `unavailable`, except `orders`.
 *
 * The `orders = true` carve-out is deliberate. Accepting an order is gated in the
 * database since F7 (`vendor_respond_to_order('accept')` raises `feature_locked`), so
 * `true` here grants nothing the database has not already decided. Guessing "locked"
 * instead would hide the order queue from every stall for the length of a deploy,
 * while `orders_auto_decline_stale` declined and refunded their paid orders.
 *
 * `onboarding_complete` is true so an approved stall is not told to finish onboarding
 * because of a blip; the lock copy for `unavailable` says what actually happened.
 */
export function lockedEntitlements(vendorId: string): Entitlements {
  const features = Object.fromEntries(FEATURE_KEYS.map((k) => [k, k === 'orders'])) as Record<
    FeatureKey,
    boolean
  >;
  const reasons: Partial<Record<FeatureKey, LockReason>> = {};
  for (const k of FEATURE_KEYS) if (k !== 'orders') reasons[k] = 'unavailable';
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
    reasons,
  };
}

/**
 * Tolerant parse of the RPC's jsonb; missing keys become locked, not thrown. A payload
 * that is not an object at all (null, a string, an array) is not entitlements: null
 * comes back and `resolveEntitlements` decides what to show. This used to return the
 * permissive set, so a null jsonb opened every feature with no error at all (F8).
 */
export function parseEntitlements(raw: unknown, vendorId: string): Entitlements | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const rf = (typeof r.features === 'object' && r.features) || {};
  const rr = (typeof r.reasons === 'object' && r.reasons) || {};
  // Start from the keys this app knows, then carry across EVERY key the
  // server sent: `vendor_entitlements` answers over `billing.vendor_feature_keys`,
  // so a feature an admin adds to that list must not be dropped on the way in
  // just because this file's tuple has not caught up (W4).
  const features = {
    ...Object.fromEntries(FEATURE_KEYS.map((k) => [k, false])),
    ...Object.fromEntries(
      Object.entries(rf as Record<string, unknown>).map(([k, v]) => [k, v === true]),
    ),
  } as Record<FeatureKey, boolean>;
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

export interface ResolveEntitlementsOptions {
  /** `process.env.NODE_ENV === 'production'`, passed in so this stays a pure function. */
  production: boolean;
  /** The "not deployed / stale schema cache" errors (`isMissingRelation` in `lib/rpc.ts`). */
  isUnresolved: (error: { message: string; code?: string }) => boolean;
  /** Wait before the one retry. */
  retryMs?: number;
  sleep?: (ms: number) => Promise<void>;
  log?: Pick<Console, 'error' | 'warn'>;
}

/** The pause before the single retry: long enough for PostgREST to reload a schema cache. */
export const ENTITLEMENTS_RETRY_MS = 300;

/**
 * Reads entitlements through `read` (which calls `vendor_entitlements` and throws the
 * PostgREST error), retrying once after ~300 ms when the read is unresolved: a
 * PGRST202/PGRST205 or missing-relation error, which is exactly what PostgREST returns
 * on a stale schema cache after a migration, or a payload that is not an object.
 *
 * Still unresolved after the retry, production logs at error level with the vendor id
 * and the code and returns `lockedEntitlements`; development warns and returns
 * `permissiveEntitlements`. Any other error is thrown, as before.
 */
export async function resolveEntitlements(
  vendorId: string,
  read: () => Promise<unknown>,
  opts: ResolveEntitlementsOptions,
): Promise<Entitlements> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log = opts.log ?? console;

  const attempt = async (): Promise<{ ent: Entitlements } | { code: string }> => {
    let raw: unknown;
    try {
      raw = await read();
    } catch (e) {
      const error = e as { message: string; code?: string };
      if (error && typeof error.message === 'string' && opts.isUnresolved(error)) {
        return { code: error.code || 'missing_relation' };
      }
      throw e;
    }
    const ent = parseEntitlements(raw, vendorId);
    if (ent) return { ent };
    const shape = raw === null ? 'null' : Array.isArray(raw) ? 'array' : typeof raw;
    return { code: `${shape}_payload` };
  };

  let result = await attempt();
  if ('code' in result) {
    await sleep(opts.retryMs ?? ENTITLEMENTS_RETRY_MS);
    result = await attempt();
  }
  if ('ent' in result) return result.ent;

  if (opts.production) {
    log.error(
      `[entitlements] vendor_entitlements unresolved for vendor ${vendorId} (code ${result.code}) after one retry; every feature locked except orders.`,
    );
    return lockedEntitlements(vendorId);
  }
  log.warn(
    `[entitlements] vendor_entitlements unresolved for vendor ${vendorId} (code ${result.code}); development only, treating every feature as on.`,
  );
  return permissiveEntitlements(vendorId);
}

/**
 * A feature key in words. The labels this app knows are written out above
 * because they are its own screens' names; anything the admin has added to
 * `billing.vendor_feature_keys` since is humanised rather than hidden.
 */
export function featureLabel(key: string): string {
  const known = FEATURE_LABELS[key as FeatureKey];
  if (known) return known;
  return key.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

/**
 * "Branding, charts and the featured listing" — a lock list in a sentence.
 * Empty gives an empty string and every caller drops its sentence: an admin
 * who locks nothing must not leave a stall reading a list of four things.
 */
export function featureListSentence(keys: readonly string[]): string {
  const labels = keys.map(featureLabel);
  if (labels.length === 0) return '';
  if (labels.length === 1) return labels[0]!;
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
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
    case 'unavailable':
      return `${label} could not load`;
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
  /** `kyc.review_turnaround_text`; null leaves the promise unsaid (W6). */
  kycTurnaround?: string | null,
): { title: string; description: string; action: LockAction | null } {
  const label = FEATURE_LABELS[feature];
  const title = lockTitle(reason, feature);
  switch (reason) {
    case 'onboarding':
      return {
        title,
        description: `Finish the Know-Your-Vendor steps and we will review your stall.${
          kycTurnaround ? ` Reviews usually take ${kycTurnaround}.` : ''
        }`,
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
    case 'unavailable':
      return {
        title,
        description:
          'Errand could not check what your stall can use just now. Reload the page in a minute; nothing on your stall has changed.',
        action: null,
      };
  }
}
