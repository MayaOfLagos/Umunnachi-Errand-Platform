import type { ComponentProps, ReactNode } from 'react';
import { statusMeta, type StatusKind, type StatusTone } from '@/lib/status';
import { cn } from '@/lib/utils';

/** Pill badges on the soft tints; text uses the `-ink` tokens so 12px passes AA. */
const TONE_CLASS: Record<StatusTone, string> = {
  neutral: 'bg-surface-2 text-text-muted',
  accent: 'bg-accent-soft text-accent',
  good: 'bg-good-soft text-good-ink',
  warn: 'bg-warn-soft text-warn-ink',
  danger: 'bg-danger-soft text-danger-ink',
  faint: 'bg-transparent text-text-faint ring-1 ring-inset ring-hairline',
};

const DOT_CLASS: Record<StatusTone, string> = {
  neutral: 'bg-text-faint',
  accent: 'bg-accent',
  good: 'bg-good',
  warn: 'bg-warn',
  danger: 'bg-danger',
  faint: 'bg-text-faint',
};

export function toneClassName(tone: StatusTone): string {
  return TONE_CLASS[tone];
}

type ByKind = {
  /** Which vocabulary in `lib/status.ts` to look the value up in. */
  kind: StatusKind;
  value: string | null | undefined;
  tone?: never;
  children?: never;
};

type ByTone = {
  tone: StatusTone;
  children: ReactNode;
  kind?: never;
  value?: never;
};

export type StatusBadgeProps = (ByKind | ByTone) & {
  /** Leading dot in the badge's colour — handy in dense tables. */
  dot?: boolean;
  size?: 'default' | 'sm';
  className?: string;
} & Omit<ComponentProps<'span'>, 'children' | 'className'>;

/**
 * `<StatusBadge kind="order" value={row.status} />` or `<StatusBadge tone="good">Paid</StatusBadge>`.
 * Server-safe. Unknown values render as a humanised neutral badge.
 */
export function StatusBadge(props: StatusBadgeProps) {
  const { dot, size = 'default', className, ...rest } = props;
  let tone: StatusTone;
  let label: ReactNode;
  let title: string | undefined = rest.title;

  if ('kind' in rest && rest.kind) {
    const meta = statusMeta(rest.kind, rest.value);
    tone = meta.tone;
    label = meta.label;
    title = title ?? meta.hint;
  } else {
    tone = rest.tone as StatusTone;
    label = rest.children;
  }

  const { kind: _kind, value: _value, tone: _tone, children: _children, ...domProps } = rest;
  void _kind;
  void _value;
  void _tone;
  void _children;

  return (
    <span
      data-slot="status-badge"
      data-tone={tone}
      title={title}
      className={cn(
        'rounded-pill inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-semibold',
        size === 'sm' ? 'h-5 px-2 text-[11px]' : 'h-6 px-2.5 text-[12px]',
        TONE_CLASS[tone],
        className,
      )}
      {...domProps}
    >
      {dot && (
        <span aria-hidden className={cn('size-1.5 shrink-0 rounded-full', DOT_CLASS[tone])} />
      )}
      {label}
    </span>
  );
}
