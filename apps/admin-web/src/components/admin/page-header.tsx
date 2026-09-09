import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { ArrowLeftIcon } from 'lucide-react';
import { InfoHint } from '@/components/admin/info-hint';
import { cn } from '@/lib/utils';

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Buttons, right-aligned on desktop, wrapping under the title on mobile. */
  actions?: ReactNode;
  /** Small "← Back to X" link above the title, for detail pages. */
  backHref?: Route;
  backLabel?: string;
  /** Rendered inline after the title — a `StatusBadge` usually. */
  badge?: ReactNode;
  /**
   * The long explanation, moved off the page and behind an info icon beside the
   * title. Use it for anything a new admin needs told once; keep `description`
   * to the few words that say what the page is.
   */
  info?: ReactNode;
  /** Key facts under the description: `<span>Joined 3d ago</span> · <span>Umunnachi</span>`. */
  meta?: ReactNode;
  /** Anything below the header row — tabs, a filter strip. */
  children?: ReactNode;
  className?: string;
}

/**
 * Title block for every page, sitting under the sticky `AdminHeader`. Server-safe.
 *
 *   <PageHeader title="Vendors" description="12 vendors across 4 markets" actions={<Button>New vendor</Button>} />
 *   <PageHeader backHref="/orders" backLabel="Orders" title="#A1B2C3" badge={<StatusBadge kind="order" value="en_route" />} meta={…} />
 */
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
    <div data-slot="page-header" className={cn('flex flex-col gap-4', className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1">
          {backHref && (
            <Link
              href={backHref}
              className="text-muted-foreground hover:text-foreground mb-1.5 inline-flex items-center gap-1 text-xs font-medium transition-colors"
            >
              <ArrowLeftIcon className="size-3.5" />
              {backLabel}
            </Link>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-balance text-xl font-semibold tracking-tight">{title}</h1>
            {info && <InfoHint label={`About this page`}>{info}</InfoHint>}
            {badge}
          </div>
          {description && (
            <p className="text-muted-foreground mt-1 text-pretty text-sm">{description}</p>
          )}
          {meta && (
            <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs [&>span+span]:before:mr-2 [&>span+span]:before:content-['·']">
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
