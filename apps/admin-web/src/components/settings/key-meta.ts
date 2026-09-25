/**
 * The settings key registry — the single place that knows what every
 * `admin_settings` key *means*: which tab it belongs on, what to call it in
 * plain English, how its value should be rendered and edited, and what an
 * operator should be warned about before they change it.
 *
 * Every key documented in `docs/CONFIG.md` has an entry. Keys that appear in
 * the table but not here still work: `metaFor()` infers a group from the key
 * prefix, humanises the label, and falls back to the validated JSON editor, so
 * the page can never hide a row it does not recognise.
 *
 * Secrets are the exception. `isSecretShapedKey` mirrors the guard inside
 * `admin_update_setting` exactly; a key that matches is never rendered with a
 * value and never editable, whatever the table says.
 */

// ---------------------------------------------------------------------------
// Secret guard — belt and braces with the RPC
// ---------------------------------------------------------------------------

/**
 * Same expression as `admin__secret_shaped_key` (migration `20260918000030`):
 * a credential WORD, bounded by the start of the key or by one of `.`, `_`, `-`.
 *
 * The old guard matched the bare substring `key`, which caught
 * `billing.feature_keys`, `billing.vendor_feature_keys` and
 * `billing.runner_feature_keys` — three ordinary settings the page then hid
 * behind a red alert telling an operator to delete them and "rotate whatever it
 * held" (defect 1). `payments.paystack_secret_key`, `smtp.host`,
 * `auth.api_key` and `x.access_token` are still refused.
 *
 * Business config never contains a credential; if one is ever written to
 * `admin_settings` the page refuses to show its value and says so instead.
 */
export const SECRET_KEY_PATTERN =
  /(^|[._-])(api[_-]?keys?|secrets?|tokens?|passwords?|smtp)([._-]|$)/i;

export function isSecretShapedKey(key: string): boolean {
  return SECRET_KEY_PATTERN.test(key);
}

/**
 * Rows no admin may write, mirroring `admin__read_only_setting`. The three
 * feature universes are a code contract — a feature exists only when code
 * enforces it — so they change with a migration, never from this page. They are
 * shown (they say what a plan may include), just never edited.
 */
export const READ_ONLY_KEYS: readonly string[] = [
  'billing.feature_keys',
  'billing.vendor_feature_keys',
  'billing.runner_feature_keys',
];

export function isReadOnlyKey(key: string): boolean {
  return READ_ONLY_KEYS.includes(key);
}

// ---------------------------------------------------------------------------
// Groups (tabs), in docs/CONFIG.md order
// ---------------------------------------------------------------------------

export const SETTING_GROUPS = [
  'pricing',
  'payments',
  'refunds',
  'dispatch',
  'runner',
  'billing',
  'timings',
  'cancellation',
  'disputes',
  'referrals',
  'market',
  'recommendations',
  'hours',
  'support',
  'features',
  'other',
] as const;

export type SettingGroup = (typeof SETTING_GROUPS)[number];

export interface GroupMeta {
  id: SettingGroup;
  label: string;
  description: string;
}

export const GROUP_META: Record<SettingGroup, GroupMeta> = {
  pricing: {
    id: 'pricing',
    label: 'Pricing',
    description: 'What a delivery costs the customer and what the platform keeps.',
  },
  payments: {
    id: 'payments',
    label: 'Payments',
    description:
      'How a customer may pay for an order, the floor on funding a wallet, what a tip may be, and what a stall or rider may withdraw. Cash on delivery is not here — it is one switch on the Runner tab, because the money it moves is a rider debt rather than a customer payment.',
  },
  refunds: {
    id: 'refunds',
    label: 'Refunds & wallet',
    description:
      'Where a refund lands, what Errand keeps out of one, and how often a customer may move money into or out of their wallet. A refund is Errand credit and arrives instantly; pushing money back to a card is Refund to card on the order, and nothing does it automatically.',
  },
  dispatch: {
    id: 'dispatch',
    label: 'Dispatch',
    description:
      'How far and how hard we look for a runner before an order fails, and which of the riders standing at the pickup point is asked first.',
  },
  runner: {
    id: 'runner',
    label: 'Runner & cash',
    description: 'What riders may do, and what happens to money they collect at the door.',
  },
  billing: {
    id: 'billing',
    label: 'Plans & billing',
    description:
      'What a stall or a rider pays when no plan applies, how long a lapsed plan is carried, and which features a lapse takes away. The plans themselves — their price, their commission and what each one includes — are on Subscription plans.',
  },
  timings: {
    id: 'timings',
    label: 'Timings',
    description: 'How long each side of an order has before we step in.',
  },
  cancellation: {
    id: 'cancellation',
    label: 'Cancellation',
    description:
      'What a customer gets back when they cancel, by the stage the order had reached. What they do not get back pays the stall and the rider for work already done.',
  },
  disputes: {
    id: 'disputes',
    label: 'Disputes',
    description: 'How long a customer has to say something went wrong after a delivery.',
  },
  referrals: {
    id: 'referrals',
    label: 'Referrals',
    description:
      'Whether the invite-a-friend programme is running, what each side is paid, which first order qualifies, and the cap that keeps it honest. The same keys are editable from the card at the top of Referrals.',
  },
  market: {
    id: 'market',
    label: 'Market days',
    description:
      'The four-day Igbo week — Eke, Orie, Afọ, Nkwọ — that every app counts from. The multiplier each day carries is on the Pricing tab.',
  },
  recommendations: {
    id: 'recommendations',
    label: 'Recommendations',
    description: 'How vendors are ranked on the customer home screen.',
  },
  hours: {
    id: 'hours',
    label: 'Hours',
    description: 'When the platform takes orders and when night pricing applies.',
  },
  support: {
    id: 'support',
    label: 'Support & brand',
    description:
      'The contact details, names and promises people are shown — including the sign-in SMS and the two addresses the admin sidebar writes to. A contact left empty is not drawn anywhere, which is the honest setting until it exists.',
  },
  features: {
    id: 'features',
    label: 'Feature flags',
    description: 'Read-only here. Flags are switched on the Feature flags page.',
  },
  other: {
    id: 'other',
    label: 'Other',
    description: 'Keys in the table that this page has no description for yet.',
  },
};

// ---------------------------------------------------------------------------
// Value types
// ---------------------------------------------------------------------------

/**
 * `emptyMeans` turns a blank input into a legitimate saved value rather than an
 * error, and says in the editor what leaving it blank does ("no limit", "never
 * lapses", "the link is not drawn").
 *
 * It saves the empty STRING, never a JSON null: `admin_update_setting` refuses a
 * SQL NULL (`value_required`) and PostgREST turns a JSON `null` body into
 * exactly that, so `null` can never reach the row. Every reader treats anything
 * that is not a number — `""` included — as "not set" (DB-2 finding,
 * 2026-09-19). Without this the honest values an admin needs, such as "no
 * limit" on active orders or an unbought support domain, would be unreachable
 * from this page.
 */
type Emptiable = { emptyMeans?: string };

export type SettingValueType =
  /** Integer kobo. Shown as ₦, edited in ₦, stored in kobo. */
  | ({ kind: 'kobo'; minNaira?: number; maxNaira?: number } & Emptiable)
  /** A percentage 0–100, one decimal place. */
  | { kind: 'percent'; min?: number; max?: number }
  /** A plain multiplier such as 1.3. */
  | { kind: 'multiplier'; min?: number; max?: number }
  /** A whole number with units ("attempts", "minutes"). */
  | ({ kind: 'integer'; min?: number; max?: number; unit?: string } & Emptiable)
  | { kind: 'boolean' }
  /** `"HH:MM"` 24-hour clock. */
  | ({ kind: 'time' } & Emptiable)
  /** `"YYYY-MM-DD"`, edited in a date field. */
  | { kind: 'date'; min?: string; max?: string }
  | ({ kind: 'text'; maxLength?: number; placeholder?: string; multiline?: boolean } & Emptiable)
  /** An email address. Empty is how a contact ships, and hides its link. */
  | ({ kind: 'email'; placeholder?: string } & Emptiable)
  /** A bare domain such as `errand.ng` — no scheme, no path. */
  | ({ kind: 'domain'; placeholder?: string } & Emptiable)
  /** One of a fixed, named set. Anything else is not a value, it is a typo. */
  | {
      kind: 'choice';
      options: readonly { value: string; label: string; hint?: string }[];
    }
  /** Nigerian phone in E.164, e.g. +2348012345678. */
  | ({ kind: 'phone' } & Emptiable)
  /** IANA timezone name. */
  | { kind: 'timezone' }
  /** A list of whole numbers — dispatch radii, and anything else counted. */
  | {
      kind: 'numberList';
      unit?: string;
      min?: number;
      max?: number;
      maxItems?: number;
      /** "Attempt" gives "Attempt 1", "Attempt 2" and "Add an attempt". */
      itemNoun?: string;
      /** True when each value must be larger than the one before it. */
      ascending?: boolean;
      /** True when an empty list is a value the admin may choose. */
      allowEmpty?: boolean;
    }
  /** A list of money amounts, typed in ₦ and stored in kobo. */
  | {
      kind: 'koboList';
      minNaira?: number;
      maxNaira?: number;
      maxItems?: number;
      itemNoun?: string;
      ascending?: boolean;
      allowEmpty?: boolean;
    }
  /** A set of ticks out of a fixed vocabulary, stored as an array of strings. */
  | {
      kind: 'checklist';
      /**
       * Where the tickable options come from. `vendorFeatures` and
       * `runnerFeatures` are resolved at render time from
       * `admin_billing_features`, so a lock list can never offer a feature the
       * platform does not have — or miss one a migration added.
       */
      source?: 'vendorFeatures' | 'runnerFeatures';
      /** Used when there is no `source`. */
      options?: readonly string[];
      optionLabels?: Readonly<Record<string, string>>;
      /** True when ticking nothing is a value the admin may choose. */
      allowEmpty?: boolean;
      /** Sentence under the ticks explaining what an unticked box does. */
      hint?: string;
    }
  /** A fixed-key object whose entries are all of one type. */
  | {
      kind: 'map';
      entryType: 'kobo' | 'percent' | 'weight';
      /** Keys the object is expected to hold, in display order. */
      entries: readonly string[];
      /** Human labels for those keys. */
      entryLabels?: Readonly<Record<string, string>>;
      /** Ceiling on one entry. Weights default to 100. */
      entryMax?: number;
      /** Unit shown after each entry, for a map that is not money or a percent. */
      entryUnit?: string;
    }
  /** An open object of village name → multiplier. Keys come from the villages table. */
  | { kind: 'villageMultipliers'; min?: number; max?: number }
  /** Anything else: a JSON textarea with parse + shape validation. */
  | { kind: 'json' };

export interface SettingMeta {
  key: string;
  group: SettingGroup;
  /** Plain-English name for the row. */
  label: string;
  /**
   * What the key means, shown in place of `admin_settings.description` when a
   * key's meaning has changed and the stored description has not caught up.
   */
  help?: string;
  type: SettingValueType;
  /**
   * A sentence shown in the editor when the new value crosses a line worth
   * naming. Returns null when there is nothing to say.
   */
  consequence?: (value: unknown) => string | null;
  /** True when this page must not offer an editor (feature flags live elsewhere). */
  readOnlyHere?: boolean;
  /**
   * Why nobody may edit this key at all, mirroring `admin__read_only_setting`.
   * Set, the row shows its value and says this instead of offering an editor.
   */
  readOnlyReason?: string;
  /**
   * True when an empty or placeholder value is something the owner still has to
   * decide, rather than a deliberate setting. Drives the "Needs the owner"
   * panel at the top of the page. `all` carries every setting's value, for the
   * few rows whose answer lives in a second setting — the Eke date and its
   * confirmation are the only pair today.
   */
  ownerMustSet?: (value: unknown, all: ReadonlyMap<string, unknown>) => string | null;
  /**
   * Position within the group, following docs/CONFIG.md rather than the
   * alphabet — "Base delivery fee" then "Fee per kilometre", not
   * "base_delivery_fee_kobo" then "custom_errand_service_fee_kobo". Filled in
   * from the registry order; unknown keys sort last.
   */
  order: number;
}

// ---------------------------------------------------------------------------
// The registry
// ---------------------------------------------------------------------------

const NAIRA = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString('en-NG')}`;

/** The seeded demo number both support contacts still hold (owner question F28). */
export const PLACEHOLDER_PHONE = '+2348012345678';

/** The placeholder Paystack domain — nobody has bought it (owner question F49). */
export const PLACEHOLDER_EMAIL_DOMAIN = 'errand.ng';

/**
 * A contact address is still the owner's to set while it is empty, and equally
 * while it sits on the domain nobody has bought: the three addresses ship as
 * samples on errand.ng so the links can be seen working, which is exactly why
 * they must keep asking to be replaced (owner answers of 2026-09-19, F27/F49).
 */
function contactTodo(value: unknown, whenEmpty: string, whenSample: string): string | null {
  if (value === '' || value == null) return whenEmpty;
  return typeof value === 'string' && value.toLowerCase().endsWith(`@${PLACEHOLDER_EMAIL_DOMAIN}`)
    ? whenSample
    : null;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** The registry as written — `order` is added below from the array index. */
type RegistryEntry = Omit<SettingMeta, 'order'>;

const REGISTRY_SOURCE: readonly RegistryEntry[] = [
  // --- Pricing -------------------------------------------------------------
  {
    key: 'pricing.base_delivery_fee_kobo',
    group: 'pricing',
    label: 'Base delivery fee',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 20000 },
  },
  {
    key: 'pricing.per_km_kobo',
    group: 'pricing',
    label: 'Fee per kilometre',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 10000 },
  },
  {
    key: 'pricing.min_delivery_fee_kobo',
    group: 'pricing',
    label: 'Minimum delivery fee',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 20000 },
  },
  {
    key: 'pricing.max_delivery_fee_kobo',
    group: 'pricing',
    label: 'Maximum delivery fee',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 100000 },
  },
  {
    key: 'pricing.service_fee_pct',
    group: 'pricing',
    label: 'Service fee',
    type: { kind: 'percent', min: 0, max: 50 },
    consequence: (v) => {
      const n = num(v);
      return n !== null && n > 10
        ? 'Above 10% the service fee starts to show up in customer complaints. Check with the product owner first.'
        : null;
    },
  },
  {
    key: 'pricing.service_fee_max_kobo',
    group: 'pricing',
    label: 'Service fee cap',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 50000 },
  },
  {
    key: 'pricing.night_multiplier',
    group: 'pricing',
    label: 'Night multiplier',
    type: { kind: 'multiplier', min: 1, max: 5 },
    consequence: (v) => {
      const n = num(v);
      return n !== null && n > 2
        ? 'Doubling the fee at night is steep. Night hours are set on the Hours tab.'
        : null;
    },
  },
  {
    key: 'pricing.rain_multiplier',
    group: 'pricing',
    label: 'Rain multiplier',
    type: { kind: 'multiplier', min: 1, max: 5 },
    consequence: () =>
      'This only applies while "Rain pricing active" (below) is on. There is no weather feed — somebody turns it on when it rains.',
  },
  {
    key: 'pricing.rain_active',
    group: 'pricing',
    label: 'Rain pricing active',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Every delivery fee is multiplied by the rain multiplier from the moment this is saved, and stays there until somebody turns it off. Nothing turns it off on its own.'
        : 'Delivery fees go back to normal straight away.',
  },
  {
    key: 'pricing.surge_zones',
    group: 'pricing',
    label: 'Surge by village',
    type: { kind: 'villageMultipliers', min: 1, max: 5 },
    consequence: (v) => {
      const count =
        v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v as object).length : 0;
      return count > 0
        ? `${count} ${count === 1 ? 'village' : 'villages'} will be charged above the standard fee straight away.`
        : null;
    },
  },
  {
    key: 'pricing.min_order_kobo',
    group: 'pricing',
    label: 'Minimum order by category',
    type: {
      kind: 'map',
      entryType: 'kobo',
      // `other` covers gas, household and anything that is not food, groceries
      // or pharmacy. It had no key at all until F11; a key ops cannot see is a
      // key ops cannot lower.
      entries: ['food', 'groceries', 'pharmacy', 'other'],
      entryLabels: {
        food: 'Food',
        groceries: 'Groceries',
        pharmacy: 'Pharmacy',
        other: 'Everything else',
      },
    },
  },
  {
    key: 'pricing.vendor_activation_fee_kobo',
    group: 'pricing',
    label: 'Stall activation fee',
    help: 'What a stall pays Errand once, to be listed. ₦0, which is what every stall on the platform has been charged. It is a row rather than a sentence so the stall terms can state the number, and so it can be changed without a migration if that ever stops being the answer.',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 100000 },
    consequence: (v) => {
      const n = num(v);
      if (n === 0 || v === '' || v === null)
        return 'Stalls are told, in writing, that there is no charge to join. That is the owner’s answer.';
      return 'Every applicant is now shown a joining fee. Nothing collects it — this row states it, it does not charge it.';
    },
  },
  {
    key: 'pricing.publish_commission',
    group: 'pricing',
    label: 'Who may see the standard commission',
    help: 'The vendor commission above is not a secret from the stalls who pay it, and it is not something to put on a public page either. This decides who is shown it. A rate one stall has negotiated is never shown to anyone but that stall, whatever this is set to — that is enforced in the database, not here.',
    type: {
      kind: 'choice',
      options: [
        {
          value: 'applicants',
          label: 'Anyone signed in',
          hint: 'Every applicant and every stall sees it; nobody signed out does. This is how the platform ships, and the owner’s answer.',
        },
        {
          value: 'public',
          label: 'Anybody',
          hint: 'It appears on pages a competitor can read without an account.',
        },
        {
          value: 'hidden',
          label: 'Nobody',
          hint: 'Applicants are told nothing. A stall still sees its own rate on its own billing page.',
        },
      ],
    },
    consequence: (v) => {
      if (v === 'public')
        return 'The standard rate becomes readable by anyone, including without an account.';
      if (v === 'hidden')
        return 'An applicant is asked to join without being told what they will pay. Stalls already signed up still see their own rate.';
      return 'Applicants and stalls see the standard rate; nobody signed out does.';
    },
  },
  {
    key: 'pricing.min_order_rule',
    group: 'pricing',
    label: 'Which minimum basket applies',
    help: 'When a stall sets its own minimum and its category has one too, this decides which is used. Read in both places a basket is checked — the price preview and the cart — so they can never disagree. Every floor above is ₦0 today, so the two rules give the same answer until one is set.',
    type: {
      kind: 'choice',
      options: [
        {
          value: 'stricter',
          label: 'The higher of the two',
          hint: 'A stall cannot undercut the platform minimum for its category. This is how the platform ships, and the owner’s answer.',
        },
        {
          value: 'vendor',
          label: 'The stall’s own',
          hint: 'Each stall decides alone and the category minimums above do nothing.',
        },
      ],
    },
    consequence: (v) =>
      v === 'vendor'
        ? 'Every category minimum above stops applying. A stall with no minimum of its own accepts any basket, however small.'
        : 'A stall’s own minimum still applies when it is the higher of the two.',
  },
  {
    key: 'pricing.road_distance_factor',
    group: 'pricing',
    label: 'Road distance factor',
    help: 'The delivery fee is measured as the crow flies from the stall to the drop-off, and a road is always longer. This is what that straight line is multiplied by before the per-km charge is applied. The distance shown on a quote is always the one actually measured; only what is charged for it moves. It never goes below 1.0 — that would charge less than the shortest possible route.',
    type: { kind: 'multiplier', min: 1, max: 3 },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n === 1)
        return 'The straight line is charged exactly, which is how the platform ships and the answer the owner gave.';
      return `A two-kilometre straight line is charged as ${(2 * n).toFixed(2)} km. Every delivery fee on the platform moves the moment this is saved.`;
    },
  },
  {
    key: 'pricing.commission_on_boost',
    group: 'pricing',
    label: 'Commission on money Errand adds',
    help: 'A rider’s fee can be raised above the delivery fee the customer paid — rain pay, a market-day uplift, free delivery the platform covers. That difference is Errand’s own money. Off, which is how it ships, charges commission on the customer’s delivery fee only, so anything Errand adds reaches the rider whole. No order on the platform has a raised fee today, so this changes nothing either way until one does.',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Errand takes its commission on the part of a rider’s fee that Errand itself is paying — charging itself a fee for its own generosity and booking it as revenue. Riders notice this one.'
        : 'Anything Errand adds on top of the delivery fee reaches the rider whole.',
  },
  {
    key: 'pricing.vendor_commission_pct',
    group: 'pricing',
    label: 'Vendor commission',
    type: { kind: 'percent', min: 0, max: 50 },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      return n > 15
        ? 'Above 15% vendors have historically pushed back. This change needs a second admin to approve it.'
        : 'Every vendor without a commission override is repriced the moment this is approved.';
    },
  },
  {
    key: 'pricing.custom_errand_service_fee_kobo',
    group: 'pricing',
    label: 'Custom errand fee',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 20000 },
    consequence: () =>
      'This flat fee, plus the delivery fee, is the whole of what a customer is charged for an errand. The shopping budget is not charged through Errand — the rider buys the goods and the customer settles that with them directly.',
  },
  {
    key: 'errands.min_budget_kobo',
    group: 'pricing',
    label: 'Errand budget — smallest',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 50000 },
    consequence: () =>
      'The smallest shopping budget a customer may authorise on an errand. Since 2026-09-14 the budget is charged at checkout and whatever the rider does not spend is returned, so this is the floor on the money a customer commits up front, not a fee.',
  },
  {
    key: 'errands.max_budget_kobo',
    group: 'pricing',
    label: 'Errand budget — largest',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 500000 },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      return n > 5000000
        ? `A customer could commit up to ${NAIRA(n)} on one errand, and a rider would carry that much through the market. The budget is charged at checkout and the change is returned, so Errand is not exposed — the rider walking around with the cash is the reason to think twice.`
        : 'The ceiling on the one money figure a customer types in themselves. The budget is charged at checkout and the unspent change goes back to them, so this bounds how much cash a rider carries, not what Errand risks.';
    },
  },
  {
    key: 'service.radius_km',
    group: 'pricing',
    label: 'Service area radius',
    help: 'How far from a village Errand delivers. It decides which village an address belongs to, whether an address is inside the service area at all, and how far a village’s surge multiplier reaches.',
    type: { kind: 'integer', min: 1, max: 100, unit: 'km' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      return n < 10
        ? `Addresses more than ${n} km from every village stop being deliverable the moment this is saved — including customers who ordered yesterday. Orders already placed are unaffected.`
        : `Addresses within ${n} km of a village can be delivered to. Widening it does not put a rider there; it only stops the app refusing the address.`;
    },
  },
  {
    key: 'pricing.market_day_multipliers',
    group: 'pricing',
    label: 'Market day multiplier',
    // The four day names come from the stored value, not from this file: the
    // migration seeds them from `public.market_day()`, which counts the week
    // from a settings-driven epoch. Naming them here would be a second copy
    // that could disagree with it.
    type: { kind: 'map', entryType: 'weight', entries: [] },
    consequence: (v) => {
      const raised =
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.entries(v as Record<string, unknown>).filter(
              ([, n]) => typeof n === 'number' && n !== 1,
            )
          : [];
      return raised.length > 0
        ? `${raised.map(([day, n]) => `${day} ×${n}`).join(', ')} — the delivery fee moves on ${raised.length === 1 ? 'that day' : 'those days'} of every four-day week, not just this one.`
        : null;
    },
  },
  {
    key: 'pricing.runner_fee_pct_of_delivery',
    group: 'pricing',
    label: "Runner's share of the delivery fee",
    type: { kind: 'percent', min: 0, max: 100 },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n === 100)
        return 'The runner is paid exactly what the customer was charged for delivery.';
      return `The customer still pays the full delivery fee; the runner is paid ${n}% of it and Errand keeps the rest. This is separate from runner commission — set both and a rider feels both.`;
    },
  },
  {
    key: 'pricing.runner_commission_pct',
    group: 'pricing',
    label: 'Runner commission',
    type: { kind: 'percent', min: 0, max: 100 },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n === 0)
        return 'No commission is taken, and the rider app shows no sign that commission exists — no line on the offer card, no ledger row, no badge. This is how the platform ships until you decide otherwise.';
      if (n > 20)
        return `Riders keep ${100 - n}% of every fee. Above 20% they do the arithmetic and start declining. Check with the product owner first.`;
      return `Every rider without an override and without a plan starts keeping ${100 - n}% of their fee, on their very next delivery. The cap below is what stops this biting hardest on the longest trips, and the deduction is shown on the offer card before they accept.`;
    },
  },
  {
    key: 'pricing.runner_commission_max_kobo',
    group: 'pricing',
    label: 'Runner commission cap (per trip)',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 20000 },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n === 0)
        return 'A cap of ₦0 means no commission is ever taken, whatever the percentage says.';
      return `Errand never takes more than ${NAIRA(n)} from one trip. This is the number riders repeat to each other: at 10% it is what turns a 10 km run from a ₦900 deduction into a ${NAIRA(n)} one, and long trips are the hardest to fill anyway.`;
    },
  },
  {
    key: 'billing.runner_default_mode',
    group: 'billing',
    label: 'Rider billing mode by default',
    help: 'How a rider is charged when there is no override and no subscription. Per-rider overrides always win.',
    // Two values, and only two. A choice list, since admin-control U1: a typo in
    // a free-text field read as neither and dropped riders through to the
    // platform percentage without telling anyone.
    type: {
      kind: 'choice',
      options: [
        {
          value: 'platform_pct',
          label: 'Commission per trip',
          hint: 'A rider with no plan pays the runner commission from the Pricing tab. This is how the platform ships.',
        },
        {
          value: 'subscription',
          label: 'A plan is expected',
          hint: 'A rider with no plan counts as lapsed and loses the sellable features.',
        },
      ],
    },
    consequence: (v) => {
      if (v === 'subscription')
        return 'Every rider without a plan and without an override counts as lapsed, and loses the sellable features. Nobody is charged more by this on its own — it is a switch for a business that expects riders to hold a plan. Errand does not, so this should stay on platform_pct.';
      if (v === 'platform_pct')
        return 'A rider with no plan and no override pays the runner commission above. This is how the platform ships.';
      return 'Only "platform_pct" and "subscription" mean anything here. Anything else reads as neither and riders fall through to the platform percentage.';
    },
  },
  {
    key: 'billing.runner_grace_days',
    group: 'billing',
    label: 'Rider plan grace period',
    type: { kind: 'integer', min: 0, max: 30, unit: 'days' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n === 0)
        return 'A rider whose payment fails loses their plan rate the same day, with no window to fix it. Payment failures in Umunnachi are usually a network, not a decision.';
      return `A rider whose plan period ends keeps their rate and every plan feature for ${n} ${n === 1 ? 'day' : 'days'} before it lapses. Their wallet, payouts, ratings and trip history are never affected, at any point — those are not sellable.`;
    },
  },
  {
    key: 'billing.runner_subscription_required',
    group: 'billing',
    label: 'Require a rider plan',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Every rider who holds no plan at all is treated as lapsed from the moment this is saved, and loses analytics, instant payout, the dispatch tie-break and surge access. They keep their wallet, payouts, ratings and trip history — those cannot be taken away. Turn this on only with the product owner.'
        : 'A rider with no plan is simply on the standard rate, which is how the platform ships. The free Runner plan is a real plan; nobody is pushed onto a paid one.',
  },
  {
    key: 'payouts.instant_enabled',
    group: 'runner',
    label: 'Offer instant payouts',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Riders whose plan includes instant payout can withdraw in the same minute, and are charged their plan’s instant fee — which the app states in full before they confirm. Next-day and same-day payouts are unaffected either way; those are never withheld.'
        : 'Nobody is offered instant payout, whatever their plan says. Use this when the payout provider is down — it is a switch for everybody at once, and it takes nothing away: every rider keeps their normal free payout.',
  },

  // --- Dispatch ------------------------------------------------------------
  {
    key: 'dispatch.radius_expansion_km',
    group: 'dispatch',
    label: 'Search radius per attempt',
    type: {
      kind: 'numberList',
      unit: 'km',
      min: 1,
      max: 50,
      maxItems: 6,
      itemNoun: 'Attempt',
      ascending: true,
    },
    consequence: (v) =>
      Array.isArray(v) && v.length > 0
        ? `Dispatch will widen the search to ${v.join(' km, ')} km across ${v.length} ${v.length === 1 ? 'attempt' : 'attempts'}. Keep the list the same length as "Maximum attempts".`
        : null,
  },
  {
    key: 'dispatch.max_attempts',
    group: 'dispatch',
    label: 'Maximum attempts',
    type: { kind: 'integer', min: 1, max: 10, unit: 'attempts' },
    consequence: (v) => {
      const n = num(v);
      return n !== null && n > 5
        ? 'More than five attempts keeps a customer waiting a long time before the order fails.'
        : null;
    },
  },
  {
    key: 'dispatch.candidates_per_attempt',
    group: 'dispatch',
    label: 'Runners tried per attempt',
    type: { kind: 'integer', min: 1, max: 50, unit: 'runners' },
  },
  {
    key: 'dispatch.offer_ttl_seconds',
    group: 'dispatch',
    label: 'Offer accept window',
    type: { kind: 'integer', min: 5, max: 120, unit: 'seconds' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n > 30)
        return 'Above 30 seconds expired offers pile up and dispatch slows down for everyone. docs/CONFIG.md says not to do this without a load test.';
      return n < 10 ? 'Under 10 seconds most runners will not see the offer in time.' : null;
    },
  },
  {
    key: 'dispatch.location_freshness_seconds',
    group: 'dispatch',
    label: 'Runner location freshness',
    type: { kind: 'integer', min: 15, max: 900, unit: 'seconds' },
    consequence: (v) => {
      const n = num(v);
      return n !== null && n > 300
        ? 'Accepting pings older than five minutes means offers go to runners who have already moved on.'
        : null;
    },
  },
  {
    key: 'dispatch.parallel_offers',
    group: 'dispatch',
    label: 'Offer to several runners at once (not in use yet)',
    help: 'Not in use yet. Dispatch offers one rider at a time and nothing reads this switch; offering several at once is a build, not a setting. The row is kept so the work has somewhere to land.',
    type: { kind: 'boolean' },
    consequence: () =>
      'Nothing changes either way today. Turning it on is a note to yourself, not a change to dispatch.',
  },
  {
    key: 'dispatch.grade_points',
    group: 'dispatch',
    label: 'What each grade is worth in dispatch',
    help: 'Points a grade is worth when riders inside one distance band are ranked. A plan’s dispatch boost is capped at one less than the smallest gap between two grades here, so money can never put a worse-graded rider ahead of a better one (ADR-004). Change these and that ceiling moves with them.',
    type: {
      kind: 'map',
      entryType: 'weight',
      // 999, not 100: a distance band is worth 1000 in `find_dispatch_candidates`,
      // so a grade worth 1000 or more would start beating distance — ADR-004's
      // layer 1. The ceiling is the highest number that cannot (DB-2 finding).
      entryMax: 999,
      entryUnit: 'points',
      entries: ['bronze', 'silver', 'gold', 'platinum'],
      entryLabels: { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', platinum: 'Platinum' },
    },
    consequence: (v) => {
      const points =
        v && typeof v === 'object' && !Array.isArray(v)
          ? ['bronze', 'silver', 'gold', 'platinum']
              .map((g) => num((v as Record<string, unknown>)[g]))
              .filter((n): n is number => n !== null)
          : [];
      if (points.length < 4) return null;
      const gaps = points.slice(1).map((p, i) => p - (points[i] ?? 0));
      const smallest = Math.min(...gaps);
      if (gaps.some((g) => g <= 0))
        return 'Grades must increase in order. A higher grade worth fewer points than a lower one inverts the ranking.';
      if (Math.max(...points) > 900)
        return 'Above 900 points a grade starts to cross a distance band, which sends orders to riders who are further away. Do not.';
      return `A plan's dispatch boost is now capped at ${Math.max(0, Math.min(999, smallest - 1))} — one less than the smallest gap between two grades, which is ${smallest}. That is what keeps money from crossing a grade. These points rank riders inside a distance band and can never move a rider out of one: that is what the band multiplier of 1,000 is for.`;
    },
  },
  {
    key: 'dispatch.granted_boost',
    group: 'dispatch',
    label: 'Boost an admin grant is worth',
    help: 'When an admin grants priority dispatch to one rider, this is the tie-break it gives inside a distance band and a grade — used when the rider’s own plan gives less. It can never exceed the plan boost ceiling (one less than the smallest gap between two grades above).',
    type: { kind: 'integer', min: 0, max: 999, unit: 'points' },
    consequence: (v) =>
      num(v) === 0
        ? 'A grant then does nothing at all: the rider keeps whatever their plan gives and the switch on their Billing tab has no effect.'
        : null,
  },
  {
    key: 'dispatch.priority_head_start_seconds',
    group: 'dispatch',
    label: 'Priority dispatch head start',
    help: 'What Vendor Pro’s priority dispatch actually buys. A stall that has it never waits; every other stall’s ready order waits this many seconds before its first rider offer — and only while a stall that has it is itself waiting for a rider, so nobody is slowed when nothing is competing. It buys speed, never position: a Pro stall is never lifted in a customer’s list (ADR-004). Capped by the rider accept window, and reduced by however long the order has already waited.',
    type: { kind: 'integer', min: 0, max: 120, unit: 'seconds' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n === 0)
        return 'Priority dispatch gives a Pro stall nothing. Every order goes to riders the moment it is ready, which is how the platform ships.';
      return n > 20
        ? `Every non-Pro stall's order waits ${n} seconds whenever a Pro stall is also waiting. That is a real delay felt by a real customer — it is bought from them, not from us.`
        : `A Pro stall's order reaches riders ${n} seconds ahead of anyone else's while they are competing.`;
    },
  },
  {
    key: 'dispatch.surge_head_start_seconds',
    group: 'dispatch',
    label: 'Surge access head start',
    help: 'What Runner Pro’s surge access actually buys. On a trip carrying a surge or market-day uplift, riders without surge access wait this many seconds before it can be offered to them. Same trip, same fee, same ranking — only first sight. If no rider with surge access is in range the trip goes to everybody immediately, so this can never leave an order with nobody to offer it to.',
    type: { kind: 'integer', min: 0, max: 120, unit: 'seconds' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n === 0)
        return 'Surge access gives a Runner Pro rider nothing. Every rider sees every trip at the same moment, which is how the platform ships.';
      return 'Nothing happens until a surge zone or a market-day multiplier is set above 1.0 — with both at 1.0 no trip on the platform is a surge trip, so there is nothing to get first sight of.';
    },
  },
  {
    key: 'score.grade_thresholds',
    group: 'dispatch',
    label: 'Score needed for each grade',
    help: 'The 0–100 runner score each grade asks for. Trips are asked for as well: silver and gold need the trip floor below, platinum needs its own. Grades buy reach in dispatch and nothing else — money cannot buy them (ADR-004). Riders are shown these numbers on their score page, so they always match what dispatch does.',
    type: {
      kind: 'map',
      entryType: 'weight',
      entries: ['silver', 'gold', 'platinum'],
      entryLabels: { silver: 'Silver', gold: 'Gold', platinum: 'Platinum' },
    },
    consequence: (v) => {
      const at = (g: string) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? num((v as Record<string, unknown>)[g])
          : null;
      const s = at('silver');
      const g = at('gold');
      const p = at('platinum');
      if (s === null || g === null || p === null) return null;
      if (!(s < g && g < p))
        return 'These must increase: silver, then gold, then platinum. Out of order, a rider can never reach the higher grade.';
      return 'Every rider is regraded on their next delivery and overnight. A rider who drops a grade loses the tie-break at a busy pickup point, nothing else.';
    },
  },
  {
    key: 'score.platinum_min_trips',
    group: 'dispatch',
    label: 'Trips needed for platinum',
    help: 'Trips inside the score window a rider needs before platinum is possible, and the volume full marks for activity are measured against. Stops one perfect week minting a platinum rider.',
    type: { kind: 'integer', min: 1, max: 500, unit: 'trips' },
  },
  {
    key: 'score.fast_decline_seconds',
    group: 'dispatch',
    label: 'Fair-decline window',
    help: 'A decline that comes with a reason inside this many seconds is a decision, not neglect, and is left out of the rider’s acceptance rate entirely. A slower decline, or one with no reason, counts against them.',
    type: { kind: 'integer', min: 0, max: 120, unit: 'seconds' },
    consequence: (v) =>
      num(v) === 0
        ? 'Every decline then counts against acceptance, including one a rider made honestly in two seconds because they were already carrying an order.'
        : null,
  },
  {
    key: 'score.window_days',
    group: 'dispatch',
    label: 'Score window',
    type: { kind: 'integer', min: 7, max: 180, unit: 'days' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n < 14)
        return 'Under two weeks a single bad day swings a rider between grades, and riders stop believing the number.';
      return n > 60
        ? 'Over two months a rider who has improved keeps carrying an old bad month, which is the complaint this window exists to avoid.'
        : 'Every runner score is recomputed over this window nightly and on every delivery.';
    },
  },
  {
    key: 'score.new_runner_grace_days',
    group: 'dispatch',
    label: 'New-rider grace',
    type: { kind: 'integer', min: 0, max: 120, unit: 'days' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      return n === 0
        ? 'With no grace a new rider starts at bronze, loses every tie-break at a busy pickup point, never reaches the trip floor, and quietly stops using the app. This is how a dispatch scheme strangles its own supply.'
        : `For their first ${n} days a new rider ranks as silver rather than bronze, so they get enough trips to earn a real grade.`;
    },
  },
  {
    key: 'score.min_trips_for_grade',
    group: 'dispatch',
    label: 'Trips before a grade is earned',
    type: { kind: 'integer', min: 1, max: 200, unit: 'trips' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      return n < 5
        ? 'Below five trips one good first delivery can mint a high grade, which is exactly what the floor is here to prevent.'
        : `A rider needs ${n} trips inside the score window before they can hold anything above bronze, and ranks as silver until they get there.`;
    },
  },
  {
    key: 'score.weights',
    group: 'dispatch',
    label: 'What the runner score is made of',
    type: {
      kind: 'map',
      entryType: 'weight',
      entries: ['acceptance', 'completion', 'on_time', 'rating', 'activity'],
      entryLabels: {
        acceptance: 'Offers accepted',
        completion: 'Jobs finished',
        on_time: 'On time',
        rating: 'Customer rating',
        activity: 'Trips in the window',
      },
    },
    consequence: (v) => {
      const total =
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.values(v as Record<string, unknown>).reduce(
              (sum: number, x) => sum + (num(x) ?? 0),
              0,
            )
          : 0;
      return total === 100
        ? 'Every rider is rescored on the next delivery and overnight. A component with no data in the window is left out rather than scored as zero.'
        : `These add up to ${total}, not 100. The score is scaled by the total, so it still lands between 0 and 100 — but the percentages riders are shown will not match what they were told.`;
    },
  },

  // --- Payments ------------------------------------------------------------
  {
    key: 'payments.wallet_enabled',
    group: 'payments',
    label: 'Pay from Errand wallet',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? null
        : 'Checkout stops offering the wallet and refuses a wallet payment from any client, including one sending the payload by hand. Balances are not frozen: refunds still land, and customers still see what they have. Every customer paying from a balance today will have to use a card instead.',
  },
  {
    key: 'payments.card_enabled',
    group: 'payments',
    label: 'Pay by card or transfer',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? null
        : 'Checkout stops offering card and bank transfer, AND wallet top-ups stop, because a top-up is a card payment. A customer with an empty wallet then has no way to pay at all unless cash is on. Use it when Paystack is down, rather than letting customers meet the failure at the Pay button.',
  },
  {
    key: 'payments.min_topup_kobo',
    group: 'payments',
    label: 'Smallest wallet top-up',
    type: { kind: 'kobo', minNaira: 50, maxNaira: 100000 },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n < 20000)
        return `A top-up of ${NAIRA(n)} costs Errand more in Paystack's flat fee than it adds to the wallet. Every one of them loses money.`;
      return `A customer topping up less than ${NAIRA(n)} is refused at the amount, before Paystack is involved. Raising it turns away small top-ups from exactly the customers most likely to make them.`;
    },
  },
  {
    key: 'payments.topup_presets_kobo',
    group: 'payments',
    label: 'Wallet top-up quick amounts',
    help: 'The quick amounts offered when a customer tops up their wallet, lowest first. An amount below the smallest top-up is not offered. A customer can always type their own amount instead.',
    type: {
      kind: 'koboList',
      minNaira: 50,
      maxNaira: 200000,
      maxItems: 6,
      itemNoun: 'Amount',
      ascending: true,
      allowEmpty: true,
    },
    consequence: (v) =>
      Array.isArray(v) && v.length === 0
        ? 'No quick amounts are offered at all: every customer types the amount themselves.'
        : null,
  },
  {
    key: 'payments.fallback_email_domain',
    group: 'payments',
    label: 'Paystack fallback email domain',
    help: 'Paystack will not start a card or transfer payment without an email, and most customers, stalls and riders sign in by phone. Their payment uses customer-<id>@<this domain> (vendor-… or runner-… for a plan), and Paystack sends its receipts there. Set it to a domain Errand owns.',
    type: {
      kind: 'domain',
      placeholder: 'errand.example',
      emptyMeans: 'nobody without an email of their own can pay by card or transfer',
    },
    ownerMustSet: (v) =>
      v === PLACEHOLDER_EMAIL_DOMAIN
        ? 'Still errand.ng, which nobody has bought. Paystack receipts for every phone-only customer go to a domain Errand does not control.'
        : null,
    consequence: (v) =>
      v === ''
        ? 'Card and transfer payments stop for everyone without an email address of their own — checkout answers a clear refusal naming this setting rather than inventing an address on a domain you did not choose. Wallet payments are unaffected.'
        : 'The next card or transfer payment by anyone without their own email uses this domain. Paystack sends the receipt there.',
  },
  {
    key: 'orders.tip_presets_kobo',
    group: 'payments',
    label: 'Tip quick amounts',
    help: 'The tip amounts offered on a delivered order, lowest first. 100% of every tip reaches the rider — settlement cannot take a cut of one. A customer can always type their own amount.',
    type: {
      kind: 'koboList',
      minNaira: 10,
      maxNaira: 20000,
      maxItems: 5,
      itemNoun: 'Tip',
      ascending: true,
      allowEmpty: true,
    },
    consequence: (v) =>
      Array.isArray(v) && v.length === 0
        ? 'No quick tips are offered; a customer who wants to tip has to type an amount.'
        : null,
  },
  {
    key: 'orders.max_tip_kobo',
    group: 'payments',
    label: 'Largest tip',
    help: 'A fat-finger guard rather than a limit on generosity: ₦20,000 on a ₦3,000 order is a mistyped amount far more often than a gift. Enforced when the tip is charged, not only by the form.',
    type: { kind: 'kobo', minNaira: 100, maxNaira: 100000 },
  },
  {
    key: 'orders.tip_default_kobo',
    group: 'payments',
    label: 'Default tip',
    help: 'The tip amount preselected at checkout or on the tipping sheet. ₦0 means nothing is preselected (owner answer F45).',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 10000 },
    consequence: (v) =>
      v === 0
        ? 'No tip is preselected; the customer chooses an amount or leaves it blank.'
        : 'This amount is preselected on the tip sheet. Customers can change or clear it before confirming.',
  },
  {
    key: 'payouts.min_amount_kobo',
    group: 'payments',
    label: 'Smallest payout',
    help: 'The least a stall or a rider may withdraw at once. Below it the transfer fee eats most of the payout.',
    type: { kind: 'kobo', minNaira: 100, maxNaira: 100000 },
  },
  {
    key: 'payouts.max_open_per_user',
    group: 'payments',
    label: 'Payouts in flight per person',
    help: 'How many payouts one stall or rider may have pending or processing at the same time. It stops a double-tap becoming two withdrawals.',
    type: { kind: 'integer', min: 1, max: 10, unit: 'payouts' },
  },

  // --- Refunds & wallet ----------------------------------------------------
  {
    key: 'refunds.destination',
    group: 'refunds',
    label: 'Where a refund lands',
    help: 'Errand holds the customer’s payment and issues the refund itself (owner decision, 19 September 2026), so a refund is Errand credit and it arrives the moment it is issued. Nothing in the system ever pushes money back to a card by itself: that is Refund to card, on the order, and it needs an admin. This setting decides what the admin dialogs propose first.',
    type: {
      kind: 'choice',
      options: [
        {
          value: 'wallet',
          label: 'Errand credit',
          hint: 'Instant, stays inside Errand, comes back as another order. The decision.',
        },
        {
          value: 'source',
          label: 'Back to the card',
          hint: 'The dialogs propose a card reversal instead. The system still never does one on its own.',
        },
      ],
    },
    consequence: (v) =>
      v === 'source'
        ? 'Every refund an admin issues will default to pushing money back to the card — days at the card network, and the money leaves Errand. Failed dispatch, a customer cancelling and a dispute still credit the wallet, because there is no automatic card reversal and there is not meant to be one.'
        : 'Every refund lands in the customer’s Errand wallet the instant it is issued.',
  },
  {
    key: 'refunds.deduction_kobo',
    group: 'refunds',
    label: 'Fee kept out of a refund',
    help: 'A flat amount Errand keeps out of every refund before crediting the wallet. It is never more than the refund itself, and what is kept is recorded on the platform ledger as “Kept out of refunds”, so it is provable. A stall that rejects or declines an order, or never answers, does not trigger it — the customer did nothing wrong there.',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 5000 },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n === 0)
        return 'No fee. Every refund reaches the customer in full, which is what the platform has always done.';
      return `Every refund Errand issues — a customer cancelling, an admin cancelling, a dispute, goodwill, and a failed dispatch — arrives ${NAIRA(n)} lighter. On a refund smaller than ${NAIRA(n)} the customer receives nothing at all and Errand keeps the lot.`;
    },
  },
  {
    key: 'wallet.customer_withdrawals_enabled',
    group: 'refunds',
    label: 'Customers may withdraw',
    help: 'Off, permanently. The owner decided on 19 September 2026 that a customer wallet is for spending on Errand — a top-up or a refund goes towards the next order and never leaves. Riders and stalls are unaffected; their payouts are above. Turning this on does not build a customer payout path, because there is none: the refusal simply changes its reason.',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Nothing happens, and that is the problem: there is no customer payout path — no bank account, no payout record, no approval queue, no KYC — so a customer who asks is still refused, now with a message saying the feature does not exist. Turn it back off unless the work has been commissioned.'
        : 'A customer asking to withdraw is told plainly that an Errand wallet is for spending on Errand, and that support cannot move it either.',
  },
  {
    key: 'wallet.topup_window_minutes',
    group: 'refunds',
    label: 'Top-up limit window',
    help: 'The stretch of time the two top-up limits below are measured over. Ten minutes is what the owner named.',
    type: {
      kind: 'integer',
      min: 1,
      max: 1440,
      unit: 'minutes',
      emptyMeans: 'both top-up limits are off',
    },
  },
  {
    key: 'wallet.topup_max_per_window',
    group: 'refunds',
    label: 'Top-ups allowed in the window',
    help: 'How many times one customer may start funding their wallet inside the window before they are refused — with a message naming the window and when it frees up, never a bare error. Every attempt counts, including one abandoned at the payment page; a retry that reuses its key does not, because it starts no new payment.',
    type: {
      kind: 'integer',
      min: 0,
      max: 100,
      unit: 'top-ups',
      emptyMeans: 'no limit on how often',
    },
    consequence: (v) => {
      const n = num(v);
      if (n === 0) return 'Wallet top-ups stop for everybody. Nobody can add money at all.';
      return null;
    },
  },
  {
    key: 'wallet.topup_max_amount_per_window_kobo',
    group: 'refunds',
    label: 'Most one customer may top up in the window',
    help: 'A ceiling on the total, not on a single top-up: there is deliberately no maximum top-up. Empty is how it ships.',
    type: { kind: 'kobo', minNaira: 500, maxNaira: 5000000, emptyMeans: 'no ceiling' },
  },
  {
    key: 'wallet.spend_window_minutes',
    group: 'refunds',
    label: 'Wallet spend limit window',
    help: 'The same idea for money going out of a wallet at checkout. Empty is how it ships, so nothing is refused at the Pay button today.',
    type: {
      kind: 'integer',
      min: 1,
      max: 1440,
      unit: 'minutes',
      emptyMeans: 'both wallet spend limits are off',
    },
  },
  {
    key: 'wallet.spend_max_per_window',
    group: 'refunds',
    label: 'Wallet payments allowed in the window',
    help: 'How many orders one customer may pay for from their wallet inside the window. Set it high enough that a real evening of ordering does not meet it — a customer who hits it is refused at the Pay button and told to pay by card.',
    type: {
      kind: 'integer',
      min: 0,
      max: 100,
      unit: 'payments',
      emptyMeans: 'no limit on how often',
    },
    consequence: (v) => {
      const n = num(v);
      if (n === 0)
        return 'Nobody can pay for an order from their wallet. Card and cash are unaffected.';
      return null;
    },
  },
  {
    key: 'wallet.spend_max_amount_per_window_kobo',
    group: 'refunds',
    label: 'Most one customer may spend from their wallet in the window',
    help: 'A ceiling on the total spent from a wallet inside the window. Empty is how it ships.',
    type: { kind: 'kobo', minNaira: 500, maxNaira: 5000000, emptyMeans: 'no ceiling' },
  },

  // --- Runner & cash -------------------------------------------------------
  {
    key: 'runner.cash_enabled',
    group: 'runner',
    label: 'Cash on delivery',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Riders can be sent orders the customer pays for in cash. The rider then holds money that belongs to Errand and the vendor, and only pays it back by riding it off or paying it in. Nothing else in this build can lose money this fast — the audit recommends leaving it off at launch. This change needs a second admin to approve it.'
        : 'No order can be created as cash on delivery. Existing debt is unaffected and riders can still pay off what they already owe.',
  },
  {
    key: 'runner.max_debt_kobo',
    group: 'runner',
    label: 'Most a rider may owe',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 100000 },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n === 0)
        return 'Zero blocks every rider who owes anything at all from going online, including one kobo of rounding. Almost certainly not what you want.';
      return `A rider holding ${NAIRA(n)} of Errand's cash cannot go online or take another cash order until they pay some of it in. Raising this raises how much one rider can walk away with.`;
    },
  },
  {
    key: 'runner.debt_auto_apply_earnings',
    group: 'runner',
    label: 'Clear debt from earnings automatically',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? null
        : 'Debt is then only cleared when a rider deliberately pays it in. Riders who owe money will keep owing it while they keep earning, and it is the ceiling rather than the ledger that stops them.',
  },
  {
    key: 'runner.delivery_photo_required',
    group: 'runner',
    label: 'Require a delivery photo',
    help: 'When on, a rider cannot confirm a delivery without a photo, and the rider app asks for exactly what the server will accept.',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Every rider on a delivery is asked for a photo before they can confirm, from their next delivery on. A rider mid-delivery sees the step appear.'
        : 'No photo is asked for and none is required. Deliveries already photographed keep theirs; disputes about "was it delivered" then rest on the code alone.',
  },
  {
    key: 'runner.require_verified_to_go_online',
    group: 'runner',
    label: 'Only verified riders may go online',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'A rider with no verification date cannot go online. This is how the platform ships.'
        : 'Anybody signed up as a rider can go online and be offered orders, verified or not. Only turn this off deliberately, and briefly.',
  },
  {
    key: 'runner.code_attempt_limit',
    group: 'runner',
    label: 'Wrong-code attempts allowed',
    help: 'Failed pickup-code and delivery-code attempts allowed on ONE order inside the window below, before the rider is locked out of that order.',
    type: { kind: 'integer', min: 1, max: 20, unit: 'attempts' },
    consequence: (v) => {
      const n = num(v);
      return n !== null && n <= 2
        ? `${n} ${n === 1 ? 'attempt' : 'attempts'} locks out a rider who mistyped once at a noisy pickup point. Support then has to unpick it.`
        : null;
    },
  },
  {
    key: 'runner.code_attempt_window_minutes',
    group: 'runner',
    label: 'Wrong-code window',
    help: 'The window failed code attempts are counted over. After it, the count starts again.',
    type: { kind: 'integer', min: 1, max: 120, unit: 'minutes' },
  },
  {
    key: 'runner.location_ping_seconds',
    group: 'runner',
    label: 'How often a rider reports position',
    help: 'How often an online rider’s app sends its position. The app honours this; the server also drops pings that arrive faster than the minimum gap below.',
    type: { kind: 'integer', min: 5, max: 300, unit: 'seconds' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      return n < 15
        ? `Pinging every ${n} seconds flattens a rider’s battery on a long shift, and dispatch cannot use positions that fresh anyway.`
        : 'Riders pick this up on their next shift. A rider whose position is older than the dispatch freshness window is not offered orders.';
    },
  },
  {
    key: 'runner.location_min_gap_seconds',
    group: 'runner',
    label: 'Smallest gap between stored positions',
    help: 'A ping closer than this to the one before it still marks the rider as seen, but writes no position row. It protects a very large table from a runaway app.',
    type: { kind: 'integer', min: 0, max: 120, unit: 'seconds' },
  },

  // --- Plans & billing -----------------------------------------------------
  // The plans themselves live on /plans. These are the defaults that apply when
  // no plan does, and the lists that say what a lapse takes away. The three
  // feature universes are here too, read-only: they say what a plan MAY include,
  // and they change with a migration because a feature exists only when code
  // enforces it (`admin__read_only_setting`).
  {
    key: 'billing.default_mode',
    group: 'billing',
    label: 'Stall billing mode by default',
    help: 'How a stall pays Errand when there is no override and no subscription. Per-stall overrides always win.',
    type: {
      kind: 'choice',
      options: [
        {
          value: 'platform_pct',
          label: 'Commission per order',
          hint: 'A stall with no plan pays the vendor commission from the Pricing tab. This is how the platform ships.',
        },
        {
          value: 'subscription',
          label: 'A plan is expected',
          hint: 'A stall with no subscription counts as lapsed and loses the sellable features.',
        },
      ],
    },
    consequence: (v) =>
      v === 'subscription'
        ? 'Every stall without a plan and without an override counts as lapsed from the moment this is saved, and loses branding, analytics and the featured listing. Their orders, menu, inventory, wallet and payouts are never affected. Turn this on only with the product owner.'
        : 'A stall with no plan simply pays the platform commission, which is how Errand ships.',
  },
  {
    key: 'billing.subscription_required',
    group: 'billing',
    label: 'Require a stall plan',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'A stall in subscription mode with no subscription is treated as lapsed from the moment this is saved.'
        : 'A stall with no subscription is simply on the commission model, which is how the platform ships.',
  },
  {
    key: 'billing.grace_days',
    group: 'billing',
    label: 'Stall plan grace period',
    help: 'Days after a stall’s subscription period ends before it lapses and the gated features lock. During grace the stall keeps its plan rate and every plan feature.',
    type: { kind: 'integer', min: 0, max: 30, unit: 'days' },
    consequence: (v) =>
      num(v) === 0
        ? 'A stall whose payment fails loses its plan rate the same day, with no window to fix it. Payment failures in Umunnachi are usually a network, not a decision.'
        : null,
  },
  {
    key: 'billing.locked_features_when_lapsed',
    group: 'billing',
    label: 'What a stall loses when its plan lapses',
    help: 'Tick a feature to take it away from a stall whose subscription has lapsed — past due beyond grace, suspended, cancelled or expired. Everything unticked stays on. The vendor app reads this list to say what a lapse locks, so it can never say something different from what happens.',
    type: {
      kind: 'checklist',
      source: 'vendorFeatures',
      allowEmpty: true,
      hint: 'Ticked means locked while lapsed. Unticked means the stall keeps it whatever their plan says.',
    },
    consequence: (v) =>
      Array.isArray(v) && v.length === 0
        ? 'A lapsed stall keeps everything. A plan then buys only its commission rate.'
        : 'Every stall already lapsed feels this immediately, and the vendor app’s lapse banner starts naming exactly these.',
  },
  {
    key: 'billing.locked_features_on_platform_pct',
    group: 'billing',
    label: 'What a stall on commission does not get',
    help: 'Tick a feature a stall only gets by holding a plan. A stall paying commission rather than a subscription does not get the ticked ones. The vendor app reads this list to say what a plan adds.',
    type: {
      kind: 'checklist',
      source: 'vendorFeatures',
      allowEmpty: true,
      hint: 'Ticked means a plan is needed for it. Unticked means every stall gets it.',
    },
    consequence: (v) =>
      Array.isArray(v) && v.length === 0
        ? 'A plan then adds no features at all to a stall on commission — it changes the rate and nothing else.'
        : null,
  },
  {
    key: 'billing.runner_locked_features_when_lapsed',
    group: 'billing',
    label: 'What a rider loses when their plan lapses',
    help: 'Tick a feature to take it away from a rider whose plan has lapsed. Trips, wallet, payouts, ratings and notifications are filtered back in whatever this list says — they are never sellable, so ticking them does nothing.',
    type: {
      kind: 'checklist',
      source: 'runnerFeatures',
      allowEmpty: true,
      hint: 'Ticked means locked while lapsed. A rider never loses their trips, wallet, payouts, ratings or notifications, whatever is ticked.',
    },
  },
  {
    key: 'billing.runner_locked_features_on_platform_pct',
    group: 'billing',
    label: 'What a rider on no plan does not get',
    help: 'Tick a feature a rider only gets by holding a plan. The same floor applies: the basics are never withheld, whatever this says.',
    type: {
      kind: 'checklist',
      source: 'runnerFeatures',
      allowEmpty: true,
      hint: 'Ticked means a plan is needed for it. A rider never loses their trips, wallet, payouts, ratings or notifications, whatever is ticked.',
    },
  },
  {
    key: 'billing.vendor_feature_keys',
    group: 'billing',
    label: 'Features a stall plan may include',
    help: 'Every feature key a vendor plan can list. This is not a preference: a feature exists only when code enforces it, so this list changes with a migration and never from this page. Removing "orders" here would lock every stall out of its own orders.',
    type: { kind: 'checklist', source: 'vendorFeatures' },
    readOnlyReason:
      'A feature exists only when code enforces it, so this list changes with a migration, never from the settings page. What each plan actually includes is on Subscription plans.',
  },
  {
    key: 'billing.runner_feature_keys',
    group: 'billing',
    label: 'Features a rider plan may include',
    help: 'Every feature key a runner plan can list. There is no key for support, deliberately: support is never withheld from a rider.',
    type: { kind: 'checklist', source: 'runnerFeatures' },
    readOnlyReason:
      'A feature exists only when code enforces it, so this list changes with a migration, never from the settings page. What each plan actually includes is on Subscription plans.',
  },
  {
    key: 'billing.feature_keys',
    group: 'billing',
    label: 'Every feature key the platform knows',
    help: 'Both audiences’ keys together. Stall and rider surfaces each read their own subset, above.',
    type: { kind: 'checklist' },
    readOnlyReason:
      'A feature exists only when code enforces it, so this list changes with a migration, never from the settings page.',
  },

  // --- Disputes ------------------------------------------------------------
  {
    key: 'disputes.window_hours',
    group: 'disputes',
    label: 'How long a customer may open a dispute',
    help: 'Counted from delivery. After it, the order is closed and a customer has to reach support instead.',
    type: { kind: 'integer', min: 1, max: 720, unit: 'hours' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      return n < 24
        ? `Under a day is short for food that turned out wrong at dinner and was noticed at breakfast. Orders delivered more than ${n} hours ago can no longer be disputed at all, including ones delivered before this change.`
        : `Orders delivered more than ${n} hours ago can no longer be disputed, including ones delivered before this change.`;
    },
  },

  // --- Market days ---------------------------------------------------------
  {
    key: 'market.eke_epoch_date',
    group: 'market',
    label: 'A date that fell on Eke',
    help: 'The four-day Igbo week — Eke, Orie, Afọ, Nkwọ — is counted from this date. Correct it once and every app, every price and every dashboard agrees.',
    type: { kind: 'date', min: '2000-01-01', max: '2100-01-01' },
    ownerMustSet: (v, all) => {
      if (typeof v !== 'string' || v === '')
        return 'Not set. Market day cannot be worked out at all until a real Eke date is entered.';
      const confirmedBy = all.get('market.eke_epoch_confirmed_by');
      if (typeof confirmedBy === 'string' && confirmedBy.trim() !== '') return null;
      return `Set to ${v}. Nobody has confirmed with the market that this really was an Eke day, and every market-day price depends on it.`;
    },
    consequence: () =>
      'Every app’s idea of today’s market day moves at once, and with it the market-day multiplier on the Pricing tab. Get it wrong by one day and Errand charges a surge on the wrong day, every four days, for ever.',
  },
  {
    key: 'market.eke_epoch_confirmed_by',
    group: 'market',
    label: 'Eke date — who confirmed it',
    help: 'Who checked with the market that the date above really fell on Eke, and when. Filling this in takes the date off the "Needs the owner" list; emptying it puts it back. Empty it whenever the date changes, until somebody has checked the new one.',
    type: {
      kind: 'text',
      maxLength: 120,
      placeholder: 'Owner, 2026-09-19',
      emptyMeans: 'nobody has confirmed the date, so it stays on the owner’s list',
    },
    consequence: (v) =>
      v === ''
        ? 'The Eke date goes back to the top of Settings as something the owner still has to confirm. No price changes.'
        : 'The Eke date stops asking to be confirmed. No price changes — this records who checked, nothing more.',
  },

  // --- Timings -------------------------------------------------------------
  {
    key: 'orders.vendor_accept_timeout_minutes',
    group: 'timings',
    label: 'Vendor accept timeout',
    type: { kind: 'integer', min: 1, max: 60, unit: 'minutes' },
    consequence: () =>
      'Live orders flag a vendor as slow once they pass this. Orders already waiting are re-judged immediately.',
  },
  {
    key: 'orders.unpaid_expiry_minutes',
    group: 'timings',
    label: 'Unpaid order expires after',
    help: 'How long an order may sit unpaid before Errand cancels it. The clock runs from the last thing that happened on the order — placing it, or the last payment attempt — so a customer whose card was declined gets the full window again, and an order somebody is paying for right now is never cancelled under them. No money moves either way: an order that was actually paid is never touched by this, whatever state it is stuck in.',
    type: {
      kind: 'integer',
      min: 1,
      max: 1440,
      unit: 'minutes',
      emptyMeans:
        'never — an unpaid order stays open for ever, which is what the platform did before this existed',
    },
    consequence: (v) => {
      const n = num(v);
      if (v === '' || v === null)
        return 'Unpaid orders stay open for ever. That is what the platform did until 19 September, and two abandoned checkouts from 12 September were still sitting open because of it.';
      if (n === 0)
        return 'Zero reads as never, not as "expire everything now". Clear the field if that is what you meant.';
      return n !== null && n <= 5
        ? `Five minutes or less is shorter than a slow bank transfer. A customer who leaves the app to open their banking app can come back to a cancelled order.`
        : null;
    },
  },
  {
    key: 'orders.ready_pickup_timeout_minutes',
    group: 'timings',
    label: 'Stuck-dispatch flag',
    help: 'How long an order may sit ready for pickup, or offered to riders, before ops and the stall see it flagged as a stuck dispatch. Nothing is cancelled or re-dispatched by it — it is the flag on the Orders list and in the stall’s queue, so somebody looks.',
    type: { kind: 'integer', min: 1, max: 240, unit: 'minutes' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      return n > 30
        ? `Nothing is flagged until ${n} minutes have passed, by which time the customer has usually rung support first.`
        : 'Both order views re-judge every waiting order against the new number as soon as this is saved.';
    },
  },
  {
    key: 'orders.stale_hours',
    group: 'timings',
    label: 'Stale-order flag',
    help: 'How long an unfinished order may go with nothing happening to it at all before ops see it flagged as stale. Admin only — no stall or rider sees this flag.',
    type: { kind: 'integer', min: 1, max: 72, unit: 'hours' },
  },
  {
    key: 'orders.accept_warning_minutes',
    group: 'timings',
    label: 'Accept-soon warning',
    help: 'How long before the accept deadline a stall’s order starts showing "accept soon" in their queue. It is a nudge, not a deadline of its own — the deadline is the vendor accept timeout above.',
    type: { kind: 'integer', min: 0, max: 60, unit: 'minutes' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      return n === 0
        ? 'No early warning: a stall sees nothing until the order is already overdue.'
        : null;
    },
  },
  {
    key: 'orders.auto_decline_enabled',
    group: 'timings',
    label: 'Auto-decline orders a stall has not accepted',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Every minute, orders still waiting on a stall past the vendor accept timeout are declined and refunded in full, and the customer is told. This is how the platform ships.'
        : 'Nothing declines an unaccepted order. It waits, flagged as a slow vendor, until a person does something about it — and the customer waits with it.',
  },
  {
    key: 'orders.max_active_per_customer',
    group: 'timings',
    label: 'Orders in progress per customer',
    help: 'The most orders one customer may have in flight at once. Counted from paid orders that have not finished; an abandoned unpaid checkout and an order in dispute do not count. Enforced at checkout and in the price preview, so a customer is told before they pay.',
    type: {
      kind: 'integer',
      min: 0,
      max: 20,
      unit: 'orders',
      emptyMeans: 'no limit — a customer may have as many orders in flight as they like',
    },
    consequence: (v) => {
      const n = num(v);
      if (v === '' || v === null) return 'No limit, which is how the platform ships.';
      if (n === 0)
        return 'Zero stops EVERY customer placing an order, immediately. It is the pause switch, not a limit — use it when something is badly wrong and you need orders to stop.';
      return n !== null && n <= 2
        ? `A customer with ${n} ${n === 1 ? 'order' : 'orders'} in flight is refused at checkout. A family ordering from two stalls at once is already at two.`
        : null;
    },
  },
  {
    key: 'orders.max_items_per_order',
    group: 'timings',
    label: 'Items per order',
    type: { kind: 'integer', min: 1, max: 200, unit: 'units' },
    consequence: (v) => {
      const n = num(v);
      if (n === null) return null;
      if (n <= 3)
        return `Checkout refuses any basket over ${n} units. That is small enough to turn away ordinary orders — a family buying three plates of rice and two drinks is already at five.`;
      return `Checkout refuses any basket over ${n} units, counting quantities rather than lines: one line of ${n + 1} is refused, and so is ${n + 1} lines of one.`;
    },
  },
  {
    key: 'orders.allow_scheduled',
    group: 'timings',
    label: 'Allow scheduled orders',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Checkout will accept an order marked for later — but nothing downstream holds it back. Dispatch, the vendor queue and the rider app all treat it as due now, so a scheduled order is simply a late one until that is built. Leave this off.'
        : 'Checkout refuses an order marked for later, which is the honest answer while nothing downstream knows how to wait.',
  },

  // --- Cancellation --------------------------------------------------------
  {
    // Owner decision, 2026-09-17 (docs/cancel-split-build/00-BRIEF.md): this is
    // the share of the FOOD refunded, not of the order. The fees follow a fixed
    // rule that no setting holds, so the help says the rule in words.
    key: 'cancellation.refund_pct',
    group: 'cancellation',
    label: 'Share of the food refunded, by cancellation stage',
    help: 'The share of the food (the items subtotal) a customer gets back when an order is cancelled at each stage; the rest of the food money is paid to the stall for what it prepared. Since admin-control K4 every stage has its own row and no stage borrows another one’s number. The fees follow a fixed rule: until a rider accepts, the delivery and service fees come back in full; once a rider has accepted, the rider is paid for the trip (never more than the delivery fee) and Errand keeps the service fee and the rest of the delivery fee. Before the stall accepts, the customer gets everything back. A stage removed from this table refunds the food in full. A custom errand has no stall, so its goods budget always comes back.',
    type: {
      kind: 'map',
      entryType: 'percent',
      // K4, migration 20260918000012: `runner_offered`, `runner_accepted` and
      // `en_route` each have their own row now, set to what the old mapping
      // produced (20, 20, 0). `order__cancel_split` reads each stage directly.
      entries: [
        'created',
        'vendor_pending',
        'vendor_accepted',
        'preparing',
        'ready_for_pickup',
        'runner_offered',
        'runner_accepted',
        'picked_up',
        'en_route',
      ],
      entryLabels: {
        created: 'Created',
        vendor_pending: 'Waiting on vendor',
        vendor_accepted: 'Vendor accepted',
        preparing: 'Preparing',
        ready_for_pickup: 'Ready for pickup',
        runner_offered: 'Offered to riders',
        runner_accepted: 'Rider accepted',
        picked_up: 'Picked up',
        en_route: 'On the way',
      },
    },
    consequence: () =>
      'Customer and admin cancels read this table at the moment of cancelling, and it moves money to the stall as well as to the customer: every point less refunded is paid to the stall instead. Changing it does not touch cancellations already made.',
  },

  // --- Referrals -----------------------------------------------------------
  // The whole programme, in one place (owner decision 2). The card at the top of
  // /referrals edits exactly these keys, through the same editor.
  {
    key: 'referral.enabled',
    group: 'referrals',
    label: 'Invite-a-friend programme',
    help: 'The master switch. Off, the customer app hides the share card and the code entry, and a code cannot be applied at all.',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Customers can share their code again and new codes can be applied. This is how the platform ships.'
        : 'No new referral can start: the share card and the code box disappear from the customer app and a code sent by hand is refused. A referral applied while the programme was ON is still honoured and still pays when the friend’s first qualifying order is delivered — turning this off does not take back a promise already made.',
  },
  {
    key: 'referral.reward_referrer_kobo',
    group: 'referrals',
    label: 'Reward for the person who shared their code',
    help: 'Paid when the friend they invited has their first qualifying order delivered. Withheld, and only theirs, once they reach the earnings cap below.',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 20000 },
    consequence: (v) =>
      num(v) === 0
        ? 'The referrer is paid nothing. The invited friend still gets their welcome bonus, and the share card still says what the friend gets. This change needs a second admin to approve it.'
        : 'Referrals already earned keep the old amount; every referral not yet settled pays the new one. This change needs a second admin to approve it.',
  },
  {
    key: 'referral.reward_invitee_kobo',
    group: 'referrals',
    label: 'Welcome bonus for the invited friend',
    help: 'Paid when their first qualifying order is delivered — including when the person who invited them has reached the earnings cap (owner decision, 2026-09-18). Every piece of referral copy in the customer app quotes this amount.',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 20000 },
    consequence: (v) =>
      num(v) === 0
        ? 'The friend is welcomed with nothing, and the customer app says so. This change needs a second admin to approve it.'
        : 'Referrals already earned keep the old amount; every referral not yet settled pays the new one. This change needs a second admin to approve it.',
  },
  {
    key: 'referral.min_order_kobo',
    group: 'referrals',
    label: 'Qualifying order minimum',
    help: 'The smallest first order that earns the rewards, measured on whichever basis is chosen below. A first order under it leaves the referral waiting — it does not fail it.',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 100000 },
    consequence: (v) =>
      num(v) === 0
        ? 'Any first order qualifies, however small.'
        : 'A friend whose first order is under this leaves the referral pending, and their next delivered order will not be their first — so that referral can no longer pay. Set the lapse window below if pending referrals should not sit for ever.',
  },
  {
    key: 'referral.min_order_basis',
    group: 'referrals',
    label: 'What the minimum is measured on',
    type: {
      kind: 'choice',
      options: [
        {
          value: 'total',
          label: 'The whole order',
          hint: 'Including delivery and service fees. This is how the platform ships.',
        },
        {
          value: 'subtotal',
          label: 'The goods only',
          hint: 'The food, or the errand budget — fees left out. A stricter test at the same number.',
        },
      ],
    },
    consequence: (v) =>
      v === 'subtotal'
        ? 'Fees stop counting towards the minimum, so the same number turns away more first orders than it did.'
        : null,
  },
  {
    key: 'referral.qualifying_order_types',
    group: 'referrals',
    label: 'Which kind of first order qualifies',
    help: 'The first delivered order of a ticked kind pays the rewards. An order of an unticked kind neither pays nor uses the referral up.',
    type: {
      kind: 'checklist',
      options: ['vendor_order', 'custom_errand'],
      optionLabels: {
        vendor_order: 'An order from a stall',
        custom_errand: 'A custom errand',
      },
      allowEmpty: true,
      hint: 'Untick a kind and it stops counting as anybody’s qualifying first order.',
    },
    consequence: (v) =>
      Array.isArray(v) && v.length === 0
        ? 'Nothing qualifies, so no referral will ever pay — the programme is off in all but name. Use the switch above instead if that is what you mean.'
        : null,
  },
  {
    key: 'referral.max_earnings_per_user_kobo',
    group: 'referrals',
    label: 'Referral earnings cap per person',
    help: 'The most one customer can ever earn from inviting friends. Past it, only the referrer’s reward is withheld — the invited friend still gets their welcome bonus (owner decision, 2026-09-18).',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 1000000, emptyMeans: 'no cap' },
    consequence: (v) => {
      const n = num(v);
      if (n === 0) return 'No cap: one customer can earn from inviting friends without limit.';
      return n !== null && n > 10000000
        ? `A cap of ${NAIRA(n)} is high enough that a fraud chain could run for a while before it bites.`
        : 'A referrer at the cap is told their friend was welcomed and that they are at the limit, rather than that a reward landed.';
    },
  },
  {
    key: 'referral.partial_reward_at_cap',
    group: 'referrals',
    label: 'Pay the part that fits under the cap',
    help: 'What happens when a referrer’s reward would take them past the earnings cap. The invited friend gets their welcome bonus either way.',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'A referrer at the cap is paid whatever is left under it, rather than nothing.'
        : 'A reward that would cross the cap is withheld whole, which is how the platform ships.',
  },
  {
    key: 'referral.pending_expiry_days',
    group: 'referrals',
    label: 'How long a referral waits before it lapses',
    help: 'Counted from the day the friend put the code in. After it, the referral lapses and pays nobody — which is the only thing that closes a referral whose first order came in under the minimum.',
    type: {
      kind: 'integer',
      min: 0,
      max: 365,
      unit: 'days',
      emptyMeans: 'a referral never lapses — it waits for ever',
    },
    consequence: (v) => {
      const n = num(v);
      if (v === '' || v == null)
        return 'Referrals wait indefinitely, which is how the platform ships. A referral whose first order missed the minimum then sits as owed for ever.';
      if (n === 0)
        return 'EVERY referral lapses, including ones already waiting. Nobody will ever be paid again. Almost certainly not what you want.';
      return `Referrals still waiting ${n} ${n === 1 ? 'day' : 'days'} after the code went in lapse and pay nobody — including ones that have been waiting since before this change.`;
    },
  },

  // --- Recommendations -----------------------------------------------------
  {
    key: 'recs.weights',
    group: 'recommendations',
    label: 'Ranking weights (not in use yet)',
    help: 'Not in use yet. These weigh `vendors_ranked_for_user`, which nothing calls: the customer home screen ranks stalls in the app, nearest distance band first. Changing this changes nothing today.',
    type: {
      kind: 'map',
      entryType: 'weight',
      entries: ['rating', 'distance', 'past_orders', 'open_now'],
      entryLabels: {
        rating: 'Vendor rating',
        distance: 'Closeness',
        past_orders: 'Boost per past order',
        open_now: 'Open right now',
      },
    },
    consequence: () =>
      'Nothing on the customer home screen moves. The screen does its own ranking; this table feeds a view nothing calls.',
  },
  {
    key: 'recs.refresh_interval_minutes',
    group: 'recommendations',
    label: 'Recommendation refresh (not in use yet)',
    help: 'Not in use yet. There is no recommendation cache to refresh; nothing reads this.',
    type: { kind: 'integer', min: 1, max: 1440, unit: 'minutes' },
  },

  // --- Hours ---------------------------------------------------------------
  // Q19: one definition of night. The pricing engine reads the night_surge pair
  // and nothing else; the platform hours are a sentence for display that no
  // function enforces. Do not relabel them as "orders refused outside these
  // hours" unless place_order starts refusing them in the same change.
  {
    key: 'hours.platform_open',
    group: 'hours',
    label: 'Platform opens',
    help: 'When the platform starts taking orders. Displayed on the customer and marketing sites. Not enforced unless "Enforce platform hours" is turned on.',
    type: { kind: 'time' },
    consequence: () =>
      'Displayed on customer and marketing surfaces. Orders are only refused outside this time if "Enforce platform hours" is on.',
  },
  {
    key: 'hours.platform_close',
    group: 'hours',
    label: 'Platform closes',
    help: 'When the platform stops taking orders. Displayed on the customer and marketing sites. Not enforced unless "Enforce platform hours" is turned on.',
    type: { kind: 'time' },
    consequence: () =>
      'Displayed on customer and marketing surfaces. Orders are only refused outside this time if "Enforce platform hours" is on.',
  },
  {
    key: 'hours.enforce_platform_hours',
    group: 'hours',
    label: 'Enforce platform hours',
    help: 'Whether orders are blocked outside platform operating hours. Off by default (operating hours are informational only).',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Customers cannot place orders outside platform opening and closing hours.'
        : 'Platform hours are informational only — stalls can accept orders whenever their own stall is open.',
  },
  {
    key: 'hours.night_surge_start',
    group: 'hours',
    label: 'Night pricing starts',
    type: { kind: 'time' },
    consequence: () =>
      'The one night window. From this time until "Night pricing ends" every delivery fee is multiplied by the night multiplier.',
  },
  {
    key: 'hours.night_surge_end',
    group: 'hours',
    label: 'Night pricing ends',
    type: { kind: 'time' },
  },
  {
    key: 'hours.timezone',
    group: 'hours',
    label: 'Reference timezone',
    help: 'The timezone every business day is measured in: what "today" means on a dashboard, when a week starts, which day an earning belongs to, when night pricing begins, and which market day it is. One setting, read by every function and view.',
    type: { kind: 'timezone' },
    consequence: () =>
      'Every dashboard total, every earnings window and every market day moves together, immediately. Money already settled is untouched — only which day it is counted in changes.',
  },

  // --- Support & brand -----------------------------------------------------
  {
    key: 'support.phone',
    group: 'support',
    label: 'Support phone',
    help: 'The number customers, stalls and riders are given to ring. Shown on every support screen.',
    type: { kind: 'phone' },
    ownerMustSet: (v) =>
      v === PLACEHOLDER_PHONE
        ? 'Still the demo number +2348012345678. Anyone who rings it reaches a stranger.'
        : null,
  },
  {
    key: 'support.runner_phone',
    group: 'support',
    label: 'Rider support phone',
    help: 'A dedicated phone number for riders to call for support. When empty, riders use the shared support phone.',
    type: { kind: 'phone', emptyMeans: 'riders use the shared support phone' },
  },
  {
    key: 'support.open',
    group: 'support',
    label: 'Support opening time',
    help: 'When customer and rider phone support opens, in HH:MM format (e.g. 08:00) in the platform timezone. Empty means always open.',
    type: { kind: 'time', emptyMeans: 'support is always open' },
  },
  {
    key: 'support.close',
    group: 'support',
    label: 'Support closing time',
    help: 'When customer and rider phone support closes, in HH:MM format (e.g. 20:00) in the platform timezone. Empty means always open. If both open and close are set, Call is hidden outside hours on the rider support page.',
    type: { kind: 'time', emptyMeans: 'support is always open' },
  },
  {
    key: 'support.whatsapp',
    group: 'support',
    label: 'Support WhatsApp',
    help: 'The number the WhatsApp button opens a chat with. Usually the same as the support phone.',
    type: { kind: 'phone' },
    ownerMustSet: (v) =>
      v === PLACEHOLDER_PHONE
        ? 'Still the demo number +2348012345678. The WhatsApp button opens a chat with nobody.'
        : null,
  },
  {
    key: 'support.email',
    group: 'support',
    label: 'Support email (customers, stalls and riders)',
    help: 'The address the three support pages offer. It holds a sample on errand.ng until the real domain is bought. Empty draws no email option at all, which is better than an address that bounces.',
    type: {
      kind: 'email',
      placeholder: 'help@example.com',
      emptyMeans: 'no email option is shown on any support page',
    },
    ownerMustSet: (v) =>
      contactTodo(
        v,
        'Empty, so no support email is offered to anybody. Needs a domain Errand owns.',
        'A sample address on errand.ng, which nobody has bought — every customer, stall and rider is being offered an address that bounces.',
      ),
    consequence: (v) =>
      v === ''
        ? 'The email option disappears from the customer, stall and rider support pages. Phone and WhatsApp are unaffected.'
        : 'This address is shown to every customer, stall and rider who opens support. Make sure somebody reads it.',
  },
  {
    key: 'admin.support_email',
    group: 'support',
    label: 'Admin sidebar — Support link',
    help: 'Where the Support link at the bottom of this admin sidebar writes to. For the people running Errand, not for customers. Empty hides the link.',
    type: {
      kind: 'email',
      placeholder: 'ops@example.com',
      emptyMeans: 'the Support link is not drawn in the sidebar',
    },
    ownerMustSet: (v) =>
      contactTodo(
        v,
        'Empty, so the Support link is missing from the admin sidebar. No domain has been bought yet.',
        'A sample address on errand.ng, which nobody has bought — the sidebar link writes to a mailbox that does not exist.',
      ),
  },
  {
    key: 'admin.feedback_email',
    group: 'support',
    label: 'Admin sidebar — Feedback link',
    help: 'Where the Feedback link at the bottom of this admin sidebar writes to. Empty hides the link.',
    type: {
      kind: 'email',
      placeholder: 'feedback@example.com',
      emptyMeans: 'the Feedback link is not drawn in the sidebar',
    },
    ownerMustSet: (v) =>
      contactTodo(
        v,
        'Empty, so the Feedback link is missing from the admin sidebar. No domain has been bought yet.',
        'A sample address on errand.ng, which nobody has bought — the sidebar link writes to a mailbox that does not exist.',
      ),
  },
  {
    key: 'support.hours',
    group: 'support',
    label: 'Support hours (display copy)',
    type: { kind: 'text', maxLength: 80, placeholder: 'Mon–Sun 07:00–22:00' },
  },
  {
    key: 'support.response_time_text',
    group: 'support',
    label: 'Reply-time promise',
    help: 'The reply-time line on the customer home screen and support page, in full. It is a promise in the customer’s own words, so it should say what support can actually do.',
    type: {
      kind: 'text',
      maxLength: 120,
      placeholder: 'Our ops team responds in under 5 minutes.',
      emptyMeans: 'no reply-time promise is shown anywhere',
    },
    consequence: (v) =>
      v === ''
        ? 'No promise is made at all, which is the honest setting until support is staffed around the clock.'
        : 'Every customer is told this, on the home screen and on the support page. Keep it true.',
  },
  {
    key: 'kyc.review_turnaround_text',
    group: 'support',
    label: 'Document review turnaround',
    help: 'How long a stall or rider is told a document review takes, as a phrase that finishes "usually takes …". Used on all seven KYC screens.',
    type: {
      kind: 'text',
      maxLength: 80,
      placeholder: 'a working day',
      emptyMeans: 'the promise is removed from the KYC screens',
    },
    consequence: (v) =>
      v === ''
        ? 'The sentence disappears from every KYC screen; applicants are told nothing about how long to wait.'
        : null,
  },
  {
    key: 'auth.otp_sms_template',
    group: 'support',
    label: 'Sign-in SMS',
    help: 'The sign-in SMS exactly as it is sent. {code} is replaced with the one-time code; nothing else is substituted. One SMS is 160 characters and Termii charges by the page, so keep it to one. The expiry it mentions is set in Supabase Auth, so change both together.',
    type: {
      kind: 'text',
      multiline: true,
      maxLength: 160,
      placeholder: 'Ndeewo! Your Errand code is {code}. It expires in 5 minutes.',
    },
    consequence: (v) => {
      if (typeof v !== 'string') return null;
      if (!v.includes('{code}'))
        return 'This message has no {code} in it, so nobody would be sent their sign-in code. Every sign-in on the platform would fail.';
      return v.length > 140
        ? `At ${v.length} characters this is close to the 160-character limit of one SMS. Past it, Termii charges for two.`
        : 'The next sign-in code sent goes out in these words.';
    },
  },
  {
    key: 'brand.name',
    group: 'support',
    label: 'Brand name (not in use yet)',
    help: 'Not in use yet. Every app, SMS and receipt writes "Errand" directly; changing this changes nothing until that work is done.',
    type: { kind: 'text', maxLength: 40, placeholder: 'Errand' },
    consequence: () =>
      'Nothing changes yet. No screen, SMS or receipt reads this row — they all write the name directly.',
  },
  {
    key: 'brand.tagline',
    group: 'support',
    label: 'Brand tagline (not in use yet)',
    help: 'Not in use yet. No screen reads it.',
    type: { kind: 'text', maxLength: 80, placeholder: 'Errands, done.' },
    consequence: () => 'Nothing changes yet. No screen reads this row.',
  },

  // --- Platform & catalogue ------------------------------------------------
  {
    key: 'catalogue.track_stock',
    group: 'other',
    label: 'Track catalogue stock',
    help: 'Whether catalogue item stock is decremented at checkout and restored on cancellation or refund. Off by default.',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Stock is decremented on checkout and restored on cancel/refund.'
        : 'Stock is checked at checkout and never decremented.',
  },
  {
    key: 'onboarding.self_serve_enabled',
    group: 'other',
    label: 'Self-serve onboarding',
    help: 'Whether self-serve stall onboarding is open to anyone. Off by default — applicants contact Errand ops via phone or WhatsApp.',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Anyone can submit a stall application form.'
        : 'Stall registration requires contacting Errand ops via WhatsApp or phone.',
  },

  // --- Feature flags (read-only here) --------------------------------------
  {
    key: 'features.diaspora_mode',
    group: 'features',
    label: 'Diaspora mode',
    type: { kind: 'boolean' },
    readOnlyHere: true,
  },
  {
    key: 'features.custom_errands',
    group: 'features',
    label: 'Custom errands',
    type: { kind: 'boolean' },
    readOnlyHere: true,
  },
  {
    key: 'features.pharmacy_category',
    group: 'features',
    label: 'Pharmacy category',
    type: { kind: 'boolean' },
    readOnlyHere: true,
  },
  {
    key: 'features.fuel_category',
    group: 'features',
    label: 'Fuel category (not in use yet)',
    help: 'Not in use yet. Fuel is not a category any app draws; turning this on shows nothing.',
    type: { kind: 'boolean' },
    readOnlyHere: true,
  },
  {
    key: 'features.parcels_category',
    group: 'features',
    label: 'Parcels category (not in use yet)',
    help: 'Not in use yet. Parcels are not a category any app draws; turning this on shows nothing.',
    type: { kind: 'boolean' },
    readOnlyHere: true,
  },
];

const REGISTRY: readonly SettingMeta[] = REGISTRY_SOURCE.map((m, index) => ({
  ...m,
  order: index,
}));

const BY_KEY = new Map(REGISTRY.map((m) => [m.key, m]));

/**
 * Prefix → group, for keys the registry has never seen. Every prefix in the
 * table has an entry: a new key seeded by a migration lands on the tab it
 * belongs to rather than on "Other", where nobody looks for it.
 *
 * `payouts` points at Payments, not Runner: a payout minimum and the number of
 * payouts in flight apply to stalls as well as riders, and the one genuinely
 * rider-only payout key (`payouts.instant_enabled`) has a curated entry that
 * keeps it on the Runner tab.
 */
const PREFIX_GROUP: Record<string, SettingGroup> = {
  pricing: 'pricing',
  errands: 'pricing',
  service: 'pricing',
  payments: 'payments',
  payouts: 'payments',
  refunds: 'refunds',
  wallet: 'refunds',
  dispatch: 'dispatch',
  score: 'dispatch',
  runner: 'runner',
  billing: 'billing',
  orders: 'timings',
  cancellation: 'cancellation',
  disputes: 'disputes',
  referral: 'referrals',
  market: 'market',
  recs: 'recommendations',
  hours: 'hours',
  support: 'support',
  admin: 'support',
  auth: 'support',
  kyc: 'support',
  brand: 'support',
  features: 'features',
  catalogue: 'other',
  onboarding: 'other',
};

/**
 * Turn `pricing.base_delivery_fee_kobo` into "Base delivery fee" for a key we
 * have no curated label for.
 */
export function humaniseKey(key: string): string {
  const tail = key.includes('.') ? key.slice(key.indexOf('.') + 1) : key;
  const words = tail
    .replace(/_kobo$/, '')
    .replace(/_pct$/, ' percent')
    .replace(/_seconds$/, ' (seconds)')
    .replace(/_minutes$/, ' (minutes)')
    .replace(/_km$/, ' (km)')
    .split(/[._]/)
    .filter(Boolean);
  if (words.length === 0) return key;
  const first = words[0] ?? '';
  return [first.charAt(0).toUpperCase() + first.slice(1), ...words.slice(1)].join(' ');
}

/** Metadata for any key, curated or not. Never throws. */
export function metaFor(key: string): SettingMeta {
  const known = BY_KEY.get(key);
  if (known) return known;
  const prefix = key.split('.')[0] ?? '';
  return {
    key,
    group: PREFIX_GROUP[prefix] ?? 'other',
    label: humaniseKey(key),
    type: { kind: 'json' },
    readOnlyHere: prefix === 'features',
    order: Number.MAX_SAFE_INTEGER,
  };
}

/** True when this page must not write the key at all, for any reason. */
export function isEditableHere(key: string): boolean {
  const meta = metaFor(key);
  return !isSecretShapedKey(key) && !isReadOnlyKey(key) && meta.readOnlyHere !== true;
}

/**
 * The value an emptied editor saves, for a type that allows one, or `null` when
 * blank is not a value for that type. Never a JSON null — see `Emptiable`.
 */
export function emptyMeansFor(type: SettingValueType): string | null {
  return 'emptyMeans' in type ? (type.emptyMeans ?? null) : null;
}

/**
 * Settings the owner still has to decide: a placeholder nobody chose, or an
 * empty contact that should not stay empty. Computed from the rows themselves —
 * there is no table of "things to do", and there should not be one.
 */
export interface OwnerTodo {
  key: string;
  label: string;
  group: SettingGroup;
  reason: string;
}

export function ownerTodosFor(rows: readonly { key: string; value: unknown }[]): OwnerTodo[] {
  const out: OwnerTodo[] = [];
  const all = new Map<string, unknown>(rows.map((r) => [r.key, r.value]));
  for (const row of rows) {
    const meta = metaFor(row.key);
    const reason = meta.ownerMustSet?.(row.value, all) ?? null;
    if (reason) out.push({ key: row.key, label: meta.label, group: meta.group, reason });
  }
  return out.sort((a, b) => metaFor(a.key).order - metaFor(b.key).order);
}

/** Sort comparator: docs/CONFIG.md order first, then the key alphabetically. */
export function compareByRegistryOrder(a: { key: string }, b: { key: string }): number {
  const ma = metaFor(a.key);
  const mb = metaFor(b.key);
  return ma.order - mb.order || ma.key.localeCompare(mb.key);
}
