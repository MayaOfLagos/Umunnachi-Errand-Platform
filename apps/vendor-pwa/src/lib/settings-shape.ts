/**
 * The shape of the platform settings the shell publishes — client-safe, so a
 * client component may type against it without pulling in `lib/settings.ts`,
 * which is `server-only`.
 *
 * Every field is an admin setting. Nothing in this app decides any of them.
 */
export interface PlatformSettings {
  /** `kyc.review_turnaround_text`. Null when ops cleared it: the sentence goes. */
  kycTurnaround: string | null;
  /** `billing.vendor_feature_keys` — what a vendor plan may include. */
  featureKeys: string[];
  /** `billing.locked_features_when_lapsed`. */
  lockedWhenLapsed: string[];
  /** `billing.locked_features_on_platform_pct`. */
  lockedOnPlatformPct: string[];
  /** `hours.timezone`, resolved and checked against `Intl`. */
  timeZone: string;
  /**
   * `market.eke_epoch_date` — a date that is an Eke day. Only the hero's
   * fallback needs it; the server's `market_day` wins whenever it is there.
   */
  marketEpoch: string | null;
}
