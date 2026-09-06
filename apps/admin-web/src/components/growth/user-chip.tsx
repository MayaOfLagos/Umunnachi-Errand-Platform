import Link from 'next/link';
import type { Route } from 'next';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface UserChipProps {
  name?: string | null;
  phone?: string | null;
  /** Route to the person's detail page, when one exists. */
  href?: Route | null;
  size?: 'default' | 'sm';
  className?: string;
}

/**
 * Small avatar + name (+ phone) chip for referrer/invitee/actor/recipient columns.
 * Local to Growth & Platform until Amara's kit `UserChip` lands (R-6) — same shape,
 * swap the import when it does.
 */
export function UserChip({ name, phone, href, size = 'default', className }: UserChipProps) {
  const label = name?.trim() || 'Unknown';
  const content = (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      <Avatar size={size === 'sm' ? 'sm' : 'default'}>
        <AvatarFallback>{initials(name)}</AvatarFallback>
      </Avatar>
      <span className="min-w-0">
        <span
          className={cn(
            'block truncate font-medium',
            size === 'sm' ? 'text-xs' : 'text-sm',
            href && 'group-hover:underline',
          )}
        >
          {label}
        </span>
        {phone && (
          <span className="text-muted-foreground block truncate text-xs">{phone}</span>
        )}
      </span>
    </span>
  );

  if (href) {
    return (
      <Link href={href} className="group inline-flex min-w-0" onClick={(e) => e.stopPropagation()}>
        {content}
      </Link>
    );
  }
  return content;
}
