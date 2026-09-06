import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface MoneyProps {
  /** Integer kobo, as stored. Negative means a debit. */
  kobo: number | null | undefined;
  /** Show a leading + / −. Default: only when `tone` is credit/debit. */
  sign?: boolean;
  /**
   * `auto` colours positive amounts as credits and negative as debits; `neutral` never
   * colours; `credit` / `debit` force the colour regardless of sign.
   */
  tone?: 'auto' | 'neutral' | 'credit' | 'debit';
  /** Monospace digits (tables); default uses tabular figures in the UI font. */
  mono?: boolean;
  fallback?: string;
  className?: string;
}

/**
 * `<Money kobo={row.total_kobo} />` → ₦4,350 · `<Money kobo={-250000} tone="auto" sign />` → −₦2,500.
 * Server-safe. Always formats with `formatNaira` (kobo → naira, en-NG grouping).
 */
export function Money({
  kobo,
  sign,
  tone = 'neutral',
  mono = false,
  fallback = '—',
  className,
}: MoneyProps) {
  if (kobo == null)
    return <span className={cn('text-muted-foreground', className)}>{fallback}</span>;

  const resolved = tone === 'auto' ? (kobo > 0 ? 'credit' : kobo < 0 ? 'debit' : 'neutral') : tone;
  const showSign = sign ?? resolved !== 'neutral';
  const prefix = showSign ? (resolved === 'debit' || kobo < 0 ? '−' : kobo > 0 ? '+' : '') : '';

  return (
    <span
      data-tone={resolved}
      className={cn(
        'whitespace-nowrap tabular-nums',
        mono && 'font-mono',
        resolved === 'credit' && 'text-emerald-700 dark:text-emerald-400',
        resolved === 'debit' && 'text-foreground',
        className,
      )}
    >
      {prefix}
      {formatNaira(Math.abs(kobo))}
    </span>
  );
}
