'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface UserChipProps {
  name?: string | null;
  /** Secondary line: phone by default, email when there is no phone. */
  phone?: string | null;
  email?: string | null;
  /** Overrides the secondary line entirely (e.g. "Runner · 4.8★"). */
  secondary?: string | null;
  avatarUrl?: string | null;
  /** Route to the person's page, when one exists. Clicks don't bubble to clickable rows. */
  href?: Route | null;
  size?: 'default' | 'sm';
  className?: string;
}

/**
 * Avatar initials + name + phone/email, for actor/customer/runner/vendor-owner columns and
 * detail headers. Lifted from Chidi's growth helper and kept API-compatible with it.
 *
 *   <UserChip name={row.customer_name} phone={row.customer_phone} href={`/customers/${row.customer_id}` as Route} />
 */
export function UserChip({
  name,
  phone,
  email,
  secondary,
  avatarUrl,
  href,
  size = 'default',
  className,
}: UserChipProps) {
  const label = name?.trim() || 'Unknown';
  const sub = secondary ?? phone ?? email ?? null;

  const content = (
    <span
      data-slot="user-chip"
      className={cn('inline-flex min-w-0 max-w-full items-center gap-2', className)}
    >
      <Avatar size={size === 'sm' ? 'sm' : 'default'}>
        {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
        <AvatarFallback className="font-medium">{initials(name)}</AvatarFallback>
      </Avatar>
      <span className="min-w-0">
        <span
          className={cn(
            'block truncate font-medium',
            size === 'sm' ? 'text-xs' : 'text-sm',
            href && 'group-hover/user-chip:underline',
          )}
        >
          {label}
        </span>
        {sub && <span className="text-muted-foreground block truncate text-xs">{sub}</span>}
      </span>
    </span>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="group/user-chip focus-visible:ring-3 focus-visible:ring-ring/50 inline-flex min-w-0 max-w-full rounded-md outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {content}
      </Link>
    );
  }
  return content;
}
