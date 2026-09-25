/**
 * The shapes of the money surfaces, and the small amount of narrowing it takes
 * to read them.
 *
 * Two kinds of thing live here.
 *
 * **1. The jsonb RPCs.** `runner_plan_state`, `runner_earnings_summary`,
 * `runner_plan_breakeven`, `runner_score_state`, `runner_payout_options` and
 * `runner_debt_summary`'s repayment call all return `jsonb`, which
 * `packages/db-types` types as `Json`. There is no generated interface for them
 * and there cannot be, so the shapes are written out here once, next to the
 * `n()` / `s()` / `b()` readers that turn an unknown key into a number, a string
 * or a boolean without ever producing `NaN` or `"undefined"` on a rider's
 * screen.
 *
 * **2. The columns `20260911000008` appends to four views.** Those are generated
 * now that the migration is pushed, and each page still intersects the generated
 * row with the interface here. That is deliberate rather than left over: it is
 * the only place the disclosure contract is written down in TypeScript, and it
 * is what turns a column disappearing from a regenerated `database.ts` into a
 * compile error rather than an `undefined` rendered as "—".
 *
 * Client-safe: no server imports.
 */

// ---------------------------------------------------------------------------
// Readers
// ---------------------------------------------------------------------------

export type Json = unknown;

/** A jsonb object, or null for anything that is not one. */
export function obj(value: Json): Record<string, Json> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, Json>;
  }
  return null;
}

export function arr(value: Json): Json[] {
  return Array.isArray(value) ? value : [];
}

/** A number, or null. Never `NaN` — a `NaN` reaching `formatNaira` prints "₦NaN". */
export function n(value: Json): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** A number with a floor, for a figure that must render even when absent. */
export function n0(value: Json): number {
  return n(value) ?? 0;
}

export function s(value: Json): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

export function b(value: Json): boolean {
  return value === true;
}

/** `pick(json, 'grace', 'ends_at')` — nested lookup that never throws. */
export function pick(value: Json, ...path: string[]): Json {
  let current: Json = value;
  for (const key of path) {
    const o = obj(current);
    if (!o) return null;
    current = o[key];
  }
  return current;
}

// ---------------------------------------------------------------------------
// The commission disclosure — Chidi's ten columns (20260911000003)
// ---------------------------------------------------------------------------

/**
 * Appended to `runner_pending_offers` and `runner_active_delivery`.
 *
 * **`show_commission` is the whole of "zero is invisible".** Never derive it
 * from `commission_kobo === 0`: an exempt rider and a rider whose cap happens to
 * be ₦0 both compute to zero, and only the flag knows which is which. Where it
 * is false, nothing renders — no line, no badge, no "0%".
 */
export interface CommissionColumns {
  runner_fee_kobo: number | null;
  commission_kobo: number | null;
  net_fee_kobo: number | null;
  /** Net fee plus the whole tip: what actually lands in the wallet. */
  payout_kobo: number | null;
  commission_rate_pct: number | null;
  commission_cap_kobo: number | null;
  commission_capped: boolean | null;
  commission_source: string | null;
  commission_plan_code: string | null;
  show_commission: boolean | null;
}

/** `runner_trips`, appended by `20260911000008`. */
export interface TripMoneyColumns {
  runner_fee_kobo: number | null;
  commission_kobo: number | null;
  payout_kobo: number | null;
  show_commission: boolean | null;
}

/** `runner_today`, appended by `20260911000008`. */
export interface TodayMoneyColumns {
  commission_today_kobo: number | null;
  paid_today_kobo: number | null;
  commission_this_week_kobo: number | null;
  paid_this_week_kobo: number | null;
  debt_kobo: number | null;
  score: number | null;
  grade: string | null;
  effective_grade: string | null;
}

/** `runner_payouts`, appended by `20260911000008`. */
export interface PayoutMoneyColumns {
  speed: string | null;
  fee_kobo: number | null;
}

// ---------------------------------------------------------------------------
// runner_earnings_summary
// ---------------------------------------------------------------------------

export interface EarningsWindow {
  trips: number;
  feeKobo: number;
  commissionKobo: number;
  tipsKobo: number;
  payoutKobo: number;
}

export interface EarningsSummary {
  today: EarningsWindow;
  week: EarningsWindow;
  prevWeek: EarningsWindow;
  month: EarningsWindow;
  allTime: EarningsWindow;
  /** The rate that applies to the *next* trip, not an average of past ones. */
  showCommission: boolean;
  ratePct: number | null;
  capKobo: number | null;
  rateSource: string | null;
  planCode: string | null;
  overrideNote: string | null;
}

function readWindow(value: Json): EarningsWindow {
  return {
    trips: n0(pick(value, 'trips')),
    feeKobo: n0(pick(value, 'fee_kobo')),
    commissionKobo: n0(pick(value, 'commission_kobo')),
    tipsKobo: n0(pick(value, 'tips_kobo')),
    payoutKobo: n0(pick(value, 'payout_kobo')),
  };
}

export function readEarningsSummary(value: Json): EarningsSummary | null {
  if (!obj(value)) return null;
  return {
    today: readWindow(pick(value, 'today')),
    week: readWindow(pick(value, 'week')),
    prevWeek: readWindow(pick(value, 'prev_week')),
    month: readWindow(pick(value, 'month')),
    allTime: readWindow(pick(value, 'all_time')),
    showCommission: b(pick(value, 'rate', 'show_commission')),
    ratePct: n(pick(value, 'rate', 'rate_pct')),
    capKobo: n(pick(value, 'rate', 'cap_kobo')),
    rateSource: s(pick(value, 'rate', 'source')),
    planCode: s(pick(value, 'rate', 'plan_code')),
    overrideNote: s(pick(value, 'rate', 'override_note')),
  };
}

// ---------------------------------------------------------------------------
// runner_plan_breakeven
// ---------------------------------------------------------------------------

export interface BreakevenOption {
  planId: string | null;
  code: string | null;
  name: string | null;
  priceKobo: number;
  ratePct: number | null;
  capKobo: number | null;
  commissionKobo: number;
  keptKobo: number;
  netKobo: number;
  /** Positive means this plan would have left the rider better off. */
  deltaKobo: number;
  isCurrent: boolean;
}

export interface Breakeven {
  windowDays: number;
  hasHistory: boolean;
  trips: number;
  feeKobo: number;
  tipsKobo: number;
  currentName: string | null;
  currentPriceKobo: number;
  currentCommissionKobo: number;
  options: BreakevenOption[];
  best: { code: string | null; name: string | null; deltaKobo: number } | null;
}

export function readBreakeven(value: Json): Breakeven | null {
  if (!obj(value)) return null;
  const best = obj(pick(value, 'best'));
  return {
    // `|| 30` turned an admin's `score.window_days` of 0 into thirty days of
    // history the rider does not have (A-Ri3). The server's number, whatever it
    // is, and 0 when it could not be read at all.
    windowDays: n0(pick(value, 'window_days')),
    hasHistory: b(pick(value, 'has_history')),
    trips: n0(pick(value, 'trips')),
    feeKobo: n0(pick(value, 'fee_kobo')),
    tipsKobo: n0(pick(value, 'tips_kobo')),
    currentName: s(pick(value, 'current', 'plan_name')),
    currentPriceKobo: n0(pick(value, 'current', 'price_kobo')),
    currentCommissionKobo: n0(pick(value, 'current', 'commission_kobo')),
    options: arr(pick(value, 'options')).map((o) => ({
      planId: s(pick(o, 'plan_id')),
      code: s(pick(o, 'code')),
      name: s(pick(o, 'name')),
      priceKobo: n0(pick(o, 'price_kobo')),
      ratePct: n(pick(o, 'rate_pct')),
      capKobo: n(pick(o, 'cap_kobo')),
      commissionKobo: n0(pick(o, 'commission_kobo')),
      keptKobo: n0(pick(o, 'kept_kobo')),
      netKobo: n0(pick(o, 'net_kobo')),
      deltaKobo: n0(pick(o, 'delta_kobo')),
      isCurrent: b(pick(o, 'is_current')),
    })),
    best: best
      ? {
          code: s(best.code),
          name: s(best.name),
          deltaKobo: n0(best.delta_kobo),
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// runner_plan_state — Amaka's read model (20260911000004)
// ---------------------------------------------------------------------------

export interface PlanTier {
  id: string | null;
  code: string | null;
  name: string | null;
  description: string | null;
  priceKobo: number;
  interval: string | null;
  ratePct: number | null;
  capKobo: number | null;
  payoutSpeed: string | null;
  payoutFeeKobo: number;
  dispatchBoost: number;
  /** Straight off the plan row. Never a list typed into a component. */
  features: string[];
  isCurrent: boolean;
}

export interface PlanState {
  status: string | null;
  lapsed: boolean;
  exempt: boolean;
  ratePct: number | null;
  capKobo: number | null;
  rateSource: string | null;
  planId: string | null;
  planCode: string | null;
  planName: string | null;
  planPriceKobo: number;
  cancelAtPeriodEnd: boolean;
  /** `renews` | `ends` | `trial_ends` | `grace_ends`, or null when there is no date left. */
  periodKind: string | null;
  periodAt: string | null;
  daysLeft: number | null;
  payoutSpeed: string | null;
  payoutFeeKobo: number;
  dispatchBoost: number;
  notice: { tone: string; headline: string; body: string } | null;
  lockedFeatures: string[];
  neverGated: string[];
  tiers: PlanTier[];
}

function strings(value: Json): string[] {
  return arr(value)
    .map((v) => s(v))
    .filter((v): v is string => v !== null);
}

export function readPlanState(value: Json): PlanState | null {
  if (!obj(value)) return null;
  const notice = obj(pick(value, 'notice'));
  return {
    status: s(pick(value, 'status')),
    lapsed: b(pick(value, 'lapsed')),
    exempt: b(pick(value, 'exempt')),
    ratePct: n(pick(value, 'fee_pct')),
    capKobo: n(pick(value, 'cap_kobo')),
    rateSource: s(pick(value, 'fee_source')),
    planId: s(pick(value, 'plan', 'id')),
    planCode: s(pick(value, 'plan', 'code')),
    planName: s(pick(value, 'plan', 'name')),
    planPriceKobo: n0(pick(value, 'plan', 'price_kobo')),
    cancelAtPeriodEnd: b(pick(value, 'cancel_at_period_end')),
    periodKind: s(pick(value, 'period_kind')),
    periodAt: s(pick(value, 'period_at')),
    daysLeft: n(pick(value, 'days_left')),
    payoutSpeed: s(pick(value, 'payout_speed')),
    payoutFeeKobo: n0(pick(value, 'payout_fee_kobo')),
    dispatchBoost: n0(pick(value, 'dispatch_boost')),
    notice: notice
      ? {
          tone: s(notice.tone) ?? 'neutral',
          headline: s(notice.headline) ?? '',
          body: s(notice.body) ?? '',
        }
      : null,
    lockedFeatures: strings(pick(value, 'locked_features')),
    neverGated: strings(pick(value, 'never_gated')),
    tiers: arr(pick(value, 'plans')).map((p) => ({
      id: s(pick(p, 'id')),
      code: s(pick(p, 'code')),
      name: s(pick(p, 'name')),
      description: s(pick(p, 'description')),
      priceKobo: n0(pick(p, 'price_kobo')),
      interval: s(pick(p, 'interval')),
      ratePct: n(pick(p, 'commission_pct')),
      capKobo: n(pick(p, 'commission_max_kobo')),
      payoutSpeed: s(pick(p, 'payout_speed')),
      payoutFeeKobo: n0(pick(p, 'payout_fee_kobo')),
      dispatchBoost: n0(pick(p, 'dispatch_boost')),
      features: strings(pick(p, 'features')),
      isCurrent: b(pick(p, 'is_current')),
    })),
  };
}

// ---------------------------------------------------------------------------
// runner_score_state
// ---------------------------------------------------------------------------

export interface ScoreComponent {
  key: string;
  label: string;
  weight: number;
  points: number;
  rate: number | null;
  measured: boolean;
  numerator: number | null;
  denominator: number | null;
  excludedFastDeclines: number | null;
}

export interface ScoreState {
  score: number;
  grade: string;
  effectiveGrade: string;
  computedAt: string | null;
  tripsInWindow: number;
  /**
   * The window the STORED breakdown was measured over — history, not the rule.
   * `runner_score_recompute` writes it; it only changes at the next recount.
   */
  windowDays: number;
  enoughData: boolean;
  components: ScoreComponent[];
  nextGrade: {
    grade: string | null;
    scoreNeeded: number | null;
    tripsNeeded: number | null;
  } | null;
  grace: {
    applied: boolean;
    endsAt: string | null;
    graceDays: number;
    minTrips: number;
    byWindow: boolean;
    byTrips: boolean;
    tripsToGo: number;
  };
  override: { grade: string | null; until: string | null } | null;
  tripsCount: number;
  /**
   * THE RULE AS IT STANDS TODAY, read live by `runner_score_state` from
   * `score.grade_thresholds`, `score.min_trips_for_grade`,
   * `score.platinum_min_trips`, `score.window_days` and
   * `score.fast_decline_seconds` (admin-control P5). Copy that describes the
   * rule uses these; copy that reports what was measured uses the breakdown
   * above. Nothing in this app types any of these numbers.
   */
  thresholds: {
    scores: Record<string, number>;
    minTrips: number;
    platinumTrips: number;
    windowDays: number;
    fastDeclineSeconds: number;
  };
}

/** The five, in the order design §4.2 lists them — weight descending, not alphabetical. */
export const SCORE_ORDER = ['acceptance', 'completion', 'on_time', 'rating', 'activity'] as const;

export function readScoreState(value: Json): ScoreState | null {
  if (!obj(value)) return null;
  const breakdown = pick(value, 'breakdown');
  const components = obj(pick(breakdown, 'components')) ?? {};
  const next = obj(pick(breakdown, 'next_grade'));
  const override = obj(pick(value, 'override'));

  const keys = [
    ...SCORE_ORDER.filter((k) => k in components),
    ...Object.keys(components).filter((k) => !SCORE_ORDER.includes(k as never)),
  ];

  return {
    score: n0(pick(value, 'score')),
    grade: s(pick(value, 'grade')) ?? 'bronze',
    effectiveGrade: s(pick(value, 'effective_grade')) ?? s(pick(value, 'grade')) ?? 'bronze',
    computedAt: s(pick(value, 'computed_at')),
    tripsInWindow: n0(pick(breakdown, 'trips_in_window')),
    windowDays: n0(pick(breakdown, 'window_days')),
    enoughData: b(pick(breakdown, 'enough_data')),
    components: keys.map((key) => {
      const c = components[key];
      return {
        key,
        label: s(pick(c, 'label')) ?? '',
        weight: n0(pick(c, 'weight')),
        points: n0(pick(c, 'points')),
        rate: n(pick(c, 'rate')),
        measured: b(pick(c, 'measured')),
        numerator: n(pick(c, 'numerator')),
        denominator: n(pick(c, 'denominator')),
        excludedFastDeclines: n(pick(c, 'excluded_fast_declines')),
      };
    }),
    nextGrade: next
      ? {
          grade: s(next.grade),
          scoreNeeded: n(next.score_needed),
          tripsNeeded: n(next.trips_needed),
        }
      : null,
    grace: {
      applied: b(pick(value, 'grace', 'applied')),
      endsAt: s(pick(value, 'grace', 'ends_at')),
      graceDays: n0(pick(value, 'grace', 'grace_days')),
      minTrips: n0(pick(value, 'grace', 'min_trips')),
      byWindow: b(pick(value, 'grace', 'by_window')),
      byTrips: b(pick(value, 'grace', 'by_trips')),
      tripsToGo: n0(pick(value, 'grace', 'trips_to_go')),
    },
    override: override ? { grade: s(override.grade), until: s(override.until) } : null,
    tripsCount: n0(pick(value, 'trips_count')),
    thresholds: {
      scores: Object.fromEntries(
        Object.entries(obj(pick(value, 'thresholds', 'scores')) ?? {}).map(([k, v]) => [k, n0(v)]),
      ),
      minTrips: n0(pick(value, 'thresholds', 'min_trips')),
      platinumTrips: n0(pick(value, 'thresholds', 'platinum_trips')),
      windowDays: n0(pick(value, 'thresholds', 'window_days')),
      fastDeclineSeconds: n0(pick(value, 'thresholds', 'fast_decline_seconds')),
    },
  };
}

// ---------------------------------------------------------------------------
// runner_payout_options
// ---------------------------------------------------------------------------

export interface PayoutOptions {
  balanceKobo: number;
  minAmountKobo: number;
  standardSpeed: string;
  instant: {
    available: boolean;
    enabled: boolean;
    entitled: boolean;
    feeKobo: number | null;
    /** `switched_off` | `needs_plan` | null — picks the sentence, never a bare "no". */
    reason: string | null;
  };
  planName: string | null;
}

export function readPayoutOptions(value: Json): PayoutOptions | null {
  if (!obj(value)) return null;
  return {
    balanceKobo: n0(pick(value, 'balance_kobo')),
    // `payouts.min_amount_kobo` is the server's, including an admin's 0 — which
    // `|| 100_000` used to turn back into a ₦1,000 floor the server would not
    // enforce (A-M5).
    minAmountKobo: n0(pick(value, 'min_amount_kobo')),
    standardSpeed: s(pick(value, 'standard', 'speed')) ?? 'next_day',
    instant: {
      available: b(pick(value, 'instant', 'available')),
      enabled: b(pick(value, 'instant', 'enabled')),
      entitled: b(pick(value, 'instant', 'entitled')),
      feeKobo: n(pick(value, 'instant', 'fee_kobo')),
      reason: s(pick(value, 'instant', 'reason')),
    },
    planName: s(pick(value, 'plan', 'name')),
  };
}

export interface RunnerSurgeAccess {
  runnerId: string | null;
  hasSurgeAccess: boolean;
  headStartSeconds: number;
  surgeConfigured: boolean;
  reason: string | null;
}

export function readSurgeAccess(value: Json): RunnerSurgeAccess | null {
  if (!obj(value)) return null;
  return {
    runnerId: s(pick(value, 'runner_id')),
    hasSurgeAccess: b(pick(value, 'has_surge_access')),
    headStartSeconds: n0(pick(value, 'head_start_seconds')),
    surgeConfigured: b(pick(value, 'surge_configured')),
    reason: s(pick(value, 'reason')),
  };
}

// ---------------------------------------------------------------------------
// Copy that more than one screen needs
// ---------------------------------------------------------------------------

/** "next_day" → "Next working day". Used on the payout chooser and the plan tiers. */
export function payoutSpeedLabel(speed: string | null | undefined): string {
  switch (speed) {
    case 'instant':
      return 'Instant';
    case 'same_day':
      return 'Same day';
    case 'next_day':
    default:
      return 'Next working day';
  }
}

/**
 * What a plan feature is called on the rider's side.
 *
 * The keys come off `subscription_plans.features` — this is a lookup, not a
 * list. A plan that gains a feature tomorrow renders it without a deploy, via
 * the humanised fallback; a plan that loses one stops showing it. Amaka's
 * audience audit found the opposite pattern in the admin dialog, where a
 * hardcoded list would have silently stripped what a rider had paid for.
 */
const FEATURE_LABEL: Record<string, string> = {
  trips: 'Trip history',
  wallet: 'Wallet',
  payouts: 'Payouts',
  ratings: 'Ratings',
  notifications: 'Job alerts',
  analytics: 'Weekly earnings breakdown',
  instant_payout: 'Instant payout',
  priority_dispatch: 'Dispatch tie-break',
  surge_access: 'Surge and market-day trips',
};

export function featureLabel(key: string): string {
  if (FEATURE_LABEL[key]) return FEATURE_LABEL[key];
  const words = key.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The grade, as a rider says it. */
export function gradeLabel(grade: string | null | undefined): string {
  if (!grade) return 'Bronze';
  return grade.charAt(0).toUpperCase() + grade.slice(1);
}
