/**
 * Formatting primitives. `Money` is server-safe and stays that way — it is the
 * most-used component in the app and a rider on 3G should not download
 * JavaScript to see a fee. `RelativeTime` has to tick, so it lives in its own
 * client module and is re-exported here so there is one import path, as
 * `03-CONTRACT.md` §6 promises.
 */
import type { ReactNode } from 'react';
import { formatNaira, formatNairaExact } from '@/lib/format';
import { cn } from '@/lib/utils';

export { RelativeTime, type RelativeTimeProps } from '@/components/oso/relative-time';

export interface MoneyProps {
  /** Integer kobo, as stored. Negative is a debit. */
  kobo: number | null | undefined;
  /**
   * `figure` is the display-scale condensed numeral for a hero amount — today's
   * earnings, the fee on an offer. `value` is a card's headline. `inline` sits
   * in a sentence or a table row at body size.
   */
  size?: 'inline' | 'value' | 'figure';
  /** `auto` colours a credit as `--go`; `neutral` never colours. */
  tone?: 'auto' | 'neutral' | 'credit' | 'debit';
  /** Force a leading + / −. Defaults to on whenever the tone resolves non-neutral. */
  sign?: boolean;
  /** Keep the kobo — for a ledger line that has to reconcile. */
  exact?: boolean;
  fallback?: string;
  className?: string;
}

const SIZE: Record<NonNullable<MoneyProps['size']>, string> = {
  inline: 'tabular-nums font-semibold',
  value: 'text-value',
  figure: 'text-figure',
};

/**
 * `<Money kobo={fee} />` → ₦1,250 · `<Money kobo={-250000} tone="auto" />` → −₦2,500
 *
 * Always tabular: a figure that re-renders every few seconds must not have its
 * digits jitter sideways as they change (§3).
 */
export function Money({
  kobo,
  size = 'inline',
  tone = 'neutral',
  sign,
  exact = false,
  fallback = '—',
  className,
}: MoneyProps) {
  if (kobo == null) return <span className={cn('text-ink-3', className)}>{fallback}</span>;

  const resolved = tone === 'auto' ? (kobo > 0 ? 'credit' : kobo < 0 ? 'debit' : 'neutral') : tone;
  const showSign = sign ?? resolved !== 'neutral';
  const prefix = showSign ? (kobo < 0 || resolved === 'debit' ? '−' : kobo > 0 ? '+' : '') : '';
  const format = exact ? formatNairaExact : formatNaira;

  return (
    <span
      data-tone={resolved}
      className={cn(
        'whitespace-nowrap',
        SIZE[size],
        resolved === 'credit' && 'text-go-ink',
        className,
      )}
    >
      {/* The sign gets its own span with a hair of space after it. Barlow
          Condensed is set with negative tracking, which pulls a leading + or −
          hard against the ₦ until the naira's two crossbars and the sign's
          stroke read as one struck-through glyph. Kerning the pair apart fixes
          it everywhere a signed figure appears. */}
      {prefix && (
        <span aria-hidden className="mr-[0.09em] tracking-normal">
          {prefix}
        </span>
      )}
      {format(Math.abs(kobo))}
    </span>
  );
}

/**
 * A big non-money numeral — a trip count, a distance, a rating. Same condensed
 * tabular treatment as `Money` so a row of figures lines up.
 */
export function Figure({
  children,
  size = 'value',
  className,
}: {
  children: ReactNode;
  size?: 'value' | 'figure';
  className?: string;
}) {
  return <span className={cn(SIZE[size], 'whitespace-nowrap', className)}>{children}</span>;
}

/**
 * A phone number a rider can tap to call. On a bike, "tap to call" is the only
 * way this ever gets used, so it is a `tel:` link and a 48px target, never
 * plain text someone has to copy.
 */
export function PhoneLink({
  phone,
  label,
  className,
}: {
  phone: string | null | undefined;
  label?: ReactNode;
  className?: string;
}) {
  if (!phone) return <span className={cn('text-ink-3', className)}>—</span>;
  return (
    <a
      href={`tel:${phone.replace(/[^\d+]/g, '')}`}
      className={cn(
        'text-ink -my-2 inline-flex min-h-12 items-center font-semibold tabular-nums underline underline-offset-4',
        className,
      )}
    >
      {label ?? phone}
    </a>
  );
}
