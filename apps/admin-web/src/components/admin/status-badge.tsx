import type { ComponentProps, ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { statusMeta, type StatusKind, type StatusTone } from '@/lib/status';
import { cn } from '@/lib/utils';

type BadgeVariant = 'default' | 'secondary' | 'destructive' | 'outline';

/** Badge variant each tone rides on; `success` and `warning` are outline + tint. */
const TONE_VARIANT: Record<StatusTone, BadgeVariant> = {
  default: 'default',
  secondary: 'secondary',
  destructive: 'destructive',
  outline: 'outline',
  success: 'outline',
  warning: 'outline',
};

/** The two tints the base Badge lacks. Tokens where possible, `dark:` for the tinted pair. */
const TONE_CLASS: Record<StatusTone, string> = {
  default: '',
  secondary: '',
  destructive: '',
  outline: '',
  success:
    'border-transparent bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  warning:
    'border-transparent bg-amber-500/15 text-amber-800 dark:bg-amber-400/20 dark:text-amber-300',
};

export function toneClassName(tone: StatusTone): string {
  return TONE_CLASS[tone];
}

export function toneVariant(tone: StatusTone): BadgeVariant {
  return TONE_VARIANT[tone];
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
  /** Leading dot in the badge's text colour — handy in dense tables. */
  dot?: boolean;
  className?: string;
} & Omit<ComponentProps<typeof Badge>, 'variant' | 'children' | 'className'>;

/**
 * `<StatusBadge kind="order" value={row.status} />` or `<StatusBadge tone="success">Paid</StatusBadge>`.
 * Server-safe. Unknown values render as a humanised outline badge.
 */
export function StatusBadge(props: StatusBadgeProps) {
  const { dot, className, ...rest } = props;
  let tone: StatusTone;
  let label: ReactNode;
  let title: string | undefined = rest.title;

  if ('kind' in rest && rest.kind) {
    const meta = statusMeta(rest.kind, rest.value);
    tone = meta.tone;
    label = meta.label;
    title = title ?? meta.hint;
  } else {
    tone = rest.tone;
    label = rest.children;
  }

  // Strip our own props so they never reach the DOM.
  const { kind: _kind, value: _value, tone: _tone, children: _children, ...domProps } = rest;
  void _kind;
  void _value;
  void _tone;
  void _children;

  return (
    <Badge
      variant={TONE_VARIANT[tone]}
      data-tone={tone}
      title={title}
      className={cn(TONE_CLASS[tone], className)}
      {...domProps}
    >
      {dot && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current opacity-70" />}
      {label}
    </Badge>
  );
}
