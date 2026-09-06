import { isValidElement, type ReactElement, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { InboxIcon } from 'lucide-react';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { cn } from '@/lib/utils';

export interface EmptyStateProps {
  /** A lucide icon component, or a ready element for anything custom. */
  icon?: LucideIcon | ReactElement;
  title: ReactNode;
  description?: ReactNode;
  /** Usually a `Button` or a `Link` styled as one. */
  action?: ReactNode;
  /** Dashed border box (default). Turn off inside table cells and cards. */
  bordered?: boolean;
  size?: 'default' | 'sm';
  className?: string;
}

function renderIcon(icon: LucideIcon | ReactElement | undefined): ReactNode {
  if (!icon) return <InboxIcon />;
  if (isValidElement(icon)) return icon;
  const Icon = icon;
  return <Icon />;
}

/**
 * Designed empty state on the `Empty` primitive. Server-safe.
 *
 *   <EmptyState icon={Bike} title="No runners online" description="Runners appear here when they go online." action={<Button>Invite a runner</Button>} />
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  bordered = true,
  size = 'default',
  className,
}: EmptyStateProps) {
  return (
    <Empty
      data-size={size}
      className={cn(bordered && 'border', size === 'sm' ? 'gap-3 p-4' : 'p-8 md:p-12', className)}
    >
      <EmptyHeader>
        <EmptyMedia variant="icon" className={cn(size === 'sm' && 'mb-0')}>
          {renderIcon(icon)}
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}
