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
 * Same expression as `admin_update_setting`'s `_key ~* '(key|secret|token|password|smtp)'`.
 * Business config never contains a credential; if one is ever written to
 * `admin_settings` the page refuses to show its value and says so instead.
 */
export const SECRET_KEY_PATTERN = /key|secret|token|password|smtp/i;

export function isSecretShapedKey(key: string): boolean {
  return SECRET_KEY_PATTERN.test(key);
}

// ---------------------------------------------------------------------------
// Groups (tabs), in docs/CONFIG.md order
// ---------------------------------------------------------------------------

export const SETTING_GROUPS = [
  'pricing',
  'payments',
  'dispatch',
  'runner',
  'timings',
  'cancellation',
  'referrals',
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
      'How a customer may pay for an order, and the floor on funding a wallet. Cash on delivery is not here — it is one switch on the Runner tab, because the money it moves is a rider debt rather than a customer payment.',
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
  referrals: {
    id: 'referrals',
    label: 'Referrals',
    description: 'What an invite is worth and the cap that keeps it honest.',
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
    description: 'The contact details and names customers see.',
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

export type SettingValueType =
  /** Integer kobo. Shown as ₦, edited in ₦, stored in kobo. */
  | { kind: 'kobo'; minNaira?: number; maxNaira?: number }
  /** A percentage 0–100, one decimal place. */
  | { kind: 'percent'; min?: number; max?: number }
  /** A plain multiplier such as 1.3. */
  | { kind: 'multiplier'; min?: number; max?: number }
  /** A whole number with units ("attempts", "minutes"). */
  | { kind: 'integer'; min?: number; max?: number; unit?: string }
  | { kind: 'boolean' }
  /** `"HH:MM"` 24-hour clock. */
  | { kind: 'time' }
  | { kind: 'text'; maxLength?: number; placeholder?: string }
  /** Nigerian phone in E.164, e.g. +2348012345678. */
  | { kind: 'phone' }
  /** IANA timezone name. */
  | { kind: 'timezone' }
  /** An ascending list of whole numbers, one per dispatch attempt. */
  | { kind: 'numberList'; unit?: string; min?: number; max?: number; maxItems?: number }
  /** A fixed-key object whose entries are all of one type. */
  | {
      kind: 'map';
      entryType: 'kobo' | 'percent' | 'weight';
      /** Keys the object is expected to hold, in display order. */
      entries: readonly string[];
      /** Human labels for those keys. */
      entryLabels?: Readonly<Record<string, string>>;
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
    label: 'Custom errand fee (Zipu m)',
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
      'The smallest shopping budget a customer may authorise on an errand. It is a spending cap for the rider, not a charge — the platform bills only the delivery and service fees.',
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
        ? `A rider would be asked to front up to ${NAIRA(n)} of their own money on one errand, and Errand does not reimburse them today. Raise this above ₦50,000 only if that is genuinely the intent.`
        : 'The ceiling on the one money figure a customer types in themselves. It bounds what a rider may be asked to spend out of pocket, which is why it is set low.';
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
    group: 'runner',
    label: 'Runner billing mode',
    // Two values, and only two: `platform_pct` or `subscription`. There is no
    // choice-list editor on this page yet, so this is a text field with the
    // values named in the consequence rather than a new input kind invented for
    // one setting. Flagged in 08-FINDINGS.md.
    type: { kind: 'text', maxLength: 20, placeholder: 'platform_pct' },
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
    group: 'runner',
    label: 'Runner plan grace period',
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
    group: 'runner',
    label: 'Require a runner plan',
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
    type: { kind: 'numberList', unit: 'km', min: 1, max: 50, maxItems: 6 },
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
    label: 'Offer to several runners at once',
    type: { kind: 'boolean' },
    consequence: (v) =>
      v === true
        ? 'Parallel offers are post-MVP and untested in production. Only turn this on with the engineer who built dispatch.'
        : null,
  },
  {
    key: 'dispatch.grade_points',
    group: 'dispatch',
    label: 'What each grade is worth in dispatch',
    type: {
      kind: 'map',
      entryType: 'weight',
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
      return smallest <= 2
        ? `The smallest gap between grades is now ${smallest} points, which a paid plan's dispatch boost (up to 2) can cross. That makes dispatch pay-to-play and breaks ADR-004.`
        : 'These points rank riders inside a distance band. They can never move a rider out of one — that is what the band multiplier of 1,000 is for.';
    },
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
    key: 'orders.ready_pickup_timeout_minutes',
    group: 'timings',
    label: 'Pickup escalation timeout',
    type: { kind: 'integer', min: 5, max: 240, unit: 'minutes' },
  },
  {
    key: 'orders.max_active_per_customer',
    group: 'timings',
    label: 'Active orders per customer',
    type: { kind: 'integer', min: 1, max: 20, unit: 'orders' },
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
    help: 'The share of the food (the items subtotal) a customer gets back when an order is cancelled at each stage; the rest of the food money is paid to the stall for what it prepared. The fees follow a fixed rule: until a rider accepts, the delivery and service fees come back in full; once a rider has accepted, the rider is paid for the trip (never more than the delivery fee) and Errand keeps the service fee and the rest of the delivery fee. Before the stall accepts, the customer gets everything back. Ready for pickup also prices the two rider stages, while dispatch looks for a rider and once one has accepted. A custom errand has no stall, so its goods budget always comes back.',
    type: {
      kind: 'map',
      entryType: 'percent',
      entries: [
        'created',
        'vendor_pending',
        'vendor_accepted',
        'preparing',
        'ready_for_pickup',
        'picked_up',
      ],
      entryLabels: {
        created: 'Created',
        vendor_pending: 'Waiting on vendor',
        vendor_accepted: 'Vendor accepted',
        preparing: 'Preparing',
        // `runner_offered` and `runner_accepted` read this key too (the food is
        // made and nobody carries it yet); the help says so. Not in the label:
        // the editor capitalises every word of an entry label.
        ready_for_pickup: 'Ready for pickup',
        picked_up: 'Picked up',
      },
    },
    consequence: () =>
      'Customer and admin cancels read this table at the moment of cancelling, and it moves money to the stall as well as to the customer: every point less refunded is paid to the stall instead. Changing it does not touch cancellations already made.',
  },

  // --- Referrals -----------------------------------------------------------
  {
    key: 'referral.reward_referrer_kobo',
    group: 'referrals',
    label: 'Reward for the referrer',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 20000 },
    consequence: () =>
      'Referrals already earned keep the old amount. This change needs a second admin to approve it.',
  },
  {
    key: 'referral.reward_invitee_kobo',
    group: 'referrals',
    label: 'Reward for the invitee',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 20000 },
    consequence: () =>
      'Referrals already earned keep the old amount. This change needs a second admin to approve it.',
  },
  {
    key: 'referral.min_order_kobo',
    group: 'referrals',
    label: 'Qualifying order minimum',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 100000 },
  },
  {
    key: 'referral.max_earnings_per_user_kobo',
    group: 'referrals',
    label: 'Referral earnings cap per person',
    type: { kind: 'kobo', minNaira: 0, maxNaira: 1000000 },
    consequence: (v) => {
      const n = num(v);
      return n !== null && n > 10000000
        ? `A cap of ${NAIRA(n)} is high enough that a fraud chain could run for a while before it bites.`
        : null;
    },
  },

  // --- Recommendations -----------------------------------------------------
  {
    key: 'recs.weights',
    group: 'recommendations',
    label: 'Ranking weights',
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
      'The customer home screen reorders on the next recommendation refresh, not instantly.',
  },
  {
    key: 'recs.refresh_interval_minutes',
    group: 'recommendations',
    label: 'Recommendation refresh',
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
    label: 'Platform opens (display only)',
    type: { kind: 'time' },
    consequence: () =>
      'Display only. Nothing refuses an order before this time, and it has no effect on price.',
  },
  {
    key: 'hours.platform_close',
    group: 'hours',
    label: 'Platform closes (display only)',
    type: { kind: 'time' },
    consequence: () =>
      'Display only. Nothing refuses an order after this time, and it does not start night pricing — "Night pricing starts" does.',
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
    type: { kind: 'timezone' },
  },

  // --- Support & brand -----------------------------------------------------
  { key: 'support.phone', group: 'support', label: 'Support phone', type: { kind: 'phone' } },
  { key: 'support.whatsapp', group: 'support', label: 'Support WhatsApp', type: { kind: 'phone' } },
  {
    key: 'support.hours',
    group: 'support',
    label: 'Support hours (display copy)',
    type: { kind: 'text', maxLength: 80, placeholder: 'Mon–Sun 07:00–22:00' },
  },
  {
    key: 'brand.name',
    group: 'support',
    label: 'Brand name',
    type: { kind: 'text', maxLength: 40, placeholder: 'Errand' },
    consequence: () => 'This name appears in every app, every SMS and every receipt.',
  },
  {
    key: 'brand.tagline',
    group: 'support',
    label: 'Brand tagline',
    type: { kind: 'text', maxLength: 80, placeholder: 'Errands, done.' },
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
    label: 'Custom errands (Zipu m)',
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
    label: 'Fuel category',
    type: { kind: 'boolean' },
    readOnlyHere: true,
  },
  {
    key: 'features.parcels_category',
    group: 'features',
    label: 'Parcels category',
    type: { kind: 'boolean' },
    readOnlyHere: true,
  },
];

const REGISTRY: readonly SettingMeta[] = REGISTRY_SOURCE.map((m, index) => ({
  ...m,
  order: index,
}));

const BY_KEY = new Map(REGISTRY.map((m) => [m.key, m]));

/** Prefix → group, for keys the registry has never seen. */
const PREFIX_GROUP: Record<string, SettingGroup> = {
  pricing: 'pricing',
  dispatch: 'dispatch',
  runner: 'runner',
  payouts: 'runner',
  orders: 'timings',
  cancellation: 'cancellation',
  referral: 'referrals',
  recs: 'recommendations',
  hours: 'hours',
  support: 'support',
  brand: 'support',
  features: 'features',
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

/** Sort comparator: docs/CONFIG.md order first, then the key alphabetically. */
export function compareByRegistryOrder(a: { key: string }, b: { key: string }): number {
  const ma = metaFor(a.key);
  const mb = metaFor(b.key);
  return ma.order - mb.order || ma.key.localeCompare(mb.key);
}
