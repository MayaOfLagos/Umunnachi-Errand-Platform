/**
 * Small display primitives, server-safe: `Money`, `PageHeader`, `KeyValue`.
 * Client ones (`RelativeTime`, `CopyButton`, `UserChip`) live in `display-client.tsx`.
 */
import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { ArrowLeftIcon } from 'lucide-react';
import { InfoHint } from '@/components/ahia/info-hint';
import { formatNaira, formatNairaExact } from '@/lib/format';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

export interface MoneyProps {
  /** Integer kobo, as stored. Negative means a debit. */
  kobo: number | null | undefined;
  /** Show a leading + / −. Default: only when `tone` resolves to credit/debit. */
  sign?: boolean;
  /** `auto` colours positive as credits (good) and negative as debits; `neutral` never colours. */
  tone?: 'auto' | 'neutral' | 'credit' | 'debit';
  /** Keep the kobo (unit prices). */
  exact?: boolean;
  fallback?: string;
  className?: string;
}

/** `<Money kobo={row.total_kobo} />` → ₦4,350 · `<Money kobo={-250000} tone="auto" />` → −₦2,500. */
export function Money({
  kobo,
  sign,
  tone = 'neutral',
  exact = false,
  fallback = '—',
  className,
}: MoneyProps) {
  if (kobo == null) return <span className={cn('text-text-faint', className)}>{fallback}</span>;
  const resolved = tone === 'auto' ? (kobo > 0 ? 'credit' : kobo < 0 ? 'debit' : 'neutral') : tone;
  const showSign = sign ?? resolved !== 'neutral';
  const prefix = showSign ? (resolved === 'debit' || kobo < 0 ? '−' : kobo > 0 ? '+' : '') : '';
  const fmt = exact ? formatNairaExact : formatNaira;
  return (
    <span
      data-tone={resolved}
      className={cn(
        'whitespace-nowrap tabular-nums',
        resolved === 'credit' && 'text-good-ink',
        className,
      )}
    >
      {prefix}
      {fmt(Math.abs(kobo))}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Page header — sits on the canvas above the first card
// ---------------------------------------------------------------------------

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Buttons, right-aligned on desktop, wrapping under the title on phones. */
  actions?: ReactNode;
  /** Small "← Orders" link above the title, for detail pages. */
  backHref?: Route;
  backLabel?: string;
  /** Rendered inline after the title — a `StatusBadge` usually. */
  badge?: ReactNode;
  /**
   * The long explanation, moved behind an info icon beside the title. Keep
   * `description` to the few words that say what the page is and put anything
   * that needs explaining once in here.
   */
  info?: ReactNode;
  /** Key facts under the description as `<span>`s. */
  meta?: ReactNode;
  children?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  actions,
  backHref,
  backLabel = 'Back',
  badge,
  info,
  meta,
  children,
  className,
}: PageHeaderProps) {
  return (
    <div data-slot="page-header" className={cn('mb-5 flex flex-col gap-4 md:mb-6', className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1">
          {backHref && (
            <Link
              href={backHref}
              className="rounded-control text-text-muted hover:text-text mb-2 inline-flex items-center gap-1 text-[13px] font-medium transition-colors"
            >
              <ArrowLeftIcon className="size-3.5" />
              {backLabel}
            </Link>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-page-title text-balance">{title}</h1>
            {info && <InfoHint label="About this page">{info}</InfoHint>}
            {badge}
          </div>
          {description && (
            <p className="text-body text-text-muted mt-1 text-pretty">{description}</p>
          )}
          {meta && (
            <div className="text-meta mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 [&>span+span]:before:mr-2 [&>span+span]:before:content-['·']">
              {meta}
            </div>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{actions}</div>
        )}
      </div>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Key / value facts
// ---------------------------------------------------------------------------

export function KeyValueList({
  columns = 1,
  className,
  children,
}: {
  columns?: 1 | 2 | 3;
  className?: string;
  children: ReactNode;
}) {
  return (
    <dl
      data-slot="key-value-list"
      className={cn(
        'grid gap-x-6 gap-y-3',
        columns === 2 && 'sm:grid-cols-2',
        columns === 3 && 'sm:grid-cols-2 lg:grid-cols-3',
        className,
      )}
    >
      {children}
    </dl>
  );
}

export function KeyValue({
  label,
  hint,
  span,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  span?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('min-w-0', span && 'sm:col-span-full', className)}>
      <dt className="text-meta">
        {label}
        {hint && <span className="ml-1 font-normal">({hint})</span>}
      </dt>
      <dd className="text-body mt-0.5 break-words">{children}</dd>
    </div>
  );
}
