/**
 * What actually happens when a stall leaves an order sitting (W3, defect 16).
 *
 * The page used to say "Accept within five minutes or the order goes back to
 * the platform automatically", and it was wrong twice. Five is
 * `orders.vendor_accept_timeout_minutes`, which an admin may change at any
 * time; and nothing goes back to the platform — `orders_auto_decline_stale`
 * DECLINES the order and REFUNDS the customer in full, and only while
 * `orders.auto_decline_enabled` is on.
 *
 * `orders.auto_decline_enabled` is a private setting today, so this app cannot
 * read it: `admin_settings_public` does not carry it, and there is no vendor
 * RPC that reports it. The third sentence below is what a stall is told while
 * that is true — accurate whichever way the switch is set — and the moment the
 * key becomes public (asked for in `05-REQUESTS.md`) the first two branches
 * take over with no further change here.
 */

const MINUTE_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
] as const;

/** "five" up to ten, "12" after that: a stall reads words, not a numeral, at this size. */
function minutesPhrase(minutes: number): string {
  const whole = Math.round(minutes);
  const word = MINUTE_WORDS[whole];
  const value = word ?? String(whole);
  return `${value} ${whole === 1 ? 'minute' : 'minutes'}`;
}

/** `orders.vendor_accept_timeout_minutes`, or null when the row is unreadable. */
export function acceptTimeoutMinutes(settings: Record<string, unknown>): number | null {
  const raw = settings['orders.vendor_accept_timeout_minutes'];
  const n = typeof raw === 'number' ? raw : Number(raw);
  // 0 is a number an admin may set — "no grace at all" — and it is honoured.
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * `orders.auto_decline_enabled` when the app can see it, `null` while the key
 * is private. Never guessed: a stall told "we will decline it for you" when the
 * cron is off is being told something Errand will not do.
 */
export function autoDeclineEnabled(settings: Record<string, unknown>): boolean | null {
  const raw = settings['orders.auto_decline_enabled'];
  return typeof raw === 'boolean' ? raw : null;
}

/**
 * `orders.unpaid_expiry_minutes`, or 30 default if missing.
 */
export function unpaidExpiryMinutes(settings: Record<string, unknown>): number | null {
  const raw = settings['orders.unpaid_expiry_minutes'];
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 30;
}

/** The Orders page's info line, from the settings rather than from a sentence. */
export function acceptRuleInfo(settings: Record<string, unknown>): string {
  const opening = 'New orders arrive on their own — there is no need to refresh.';
  const unpaid = unpaidExpiryMinutes(settings);
  const unpaidSentence = unpaid
    ? ` Unpaid orders never reach your queue, and cancel automatically after ${minutesPhrase(unpaid)}.`
    : ' Unpaid orders never reach your queue.';

  const minutes = acceptTimeoutMinutes(settings);
  if (minutes === null) return `${opening}${unpaidSentence}`;

  const within = `Accept within ${minutesPhrase(minutes)}`;
  switch (autoDeclineEnabled(settings)) {
    case true:
      return `${opening} ${within}: after that Errand declines the order for you and refunds the customer in full.${unpaidSentence}`;
    case false:
      return `${opening} ${within} so the customer is not left waiting. Errand is not declining late orders for you at the moment, so one left sitting stays yours.${unpaidSentence}`;
    default:
      return `${opening} ${within}: a late order can be declined for you, and the customer is refunded in full when it is.${unpaidSentence}`;
  }
}
