import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { ArrowLeftIcon } from 'lucide-react';
import { InfoHint } from '@/components/oso/info-hint';
import { cn } from '@/lib/utils';

export interface PageHeaderProps {
  title: ReactNode;
  /** A few words saying what the page is. Not a paragraph — see `info`. */
  description?: ReactNode;
  /**
   * The long explanation, moved behind the info icon. Anything a rider needs
   * told once goes here so the screen itself stays glanceable.
   */
  info?: ReactNode;
  /** Buttons. On a phone they wrap under the title, full width. */
  actions?: ReactNode;
  /** "← Trips" above the title, on a detail page. */
  backHref?: Route;
  backLabel?: string;
  /** Rendered inline after the title — usually a `<StatusPill />`. */
  badge?: ReactNode;
  className?: string;
}

/**
 * The title block at the top of a tab. Condensed 26px, because it is a road
 * sign, not a document heading.
 *
 * Note what is deliberately missing: there is no app bar, no logo and no
 * hamburger. A rider has four destinations and they are all in the footer nav
 * where a thumb can reach them (§7); repeating navigation at the top of the
 * screen would only cost vertical space we need for the one loud thing.
 *
 * Server-safe.
 */
export function PageHeader({
  title,
  description,
  info,
  actions,
  backHref,
  backLabel = 'Back',
  badge,
  className,
}: PageHeaderProps) {
  return (
    <header data-slot="page-header" className={cn('mb-3 flex flex-col gap-2', className)}>
      {backHref && (
        <Link
          href={backHref}
          className="text-ink-2 hover:text-ink -my-2 inline-flex h-12 w-fit items-center gap-1.5 text-[15px] font-semibold transition-colors"
        >
          <ArrowLeftIcon className="size-[18px]" strokeWidth={2} aria-hidden />
          {backLabel}
        </Link>
      )}

      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
        <h1 className="text-page-title text-ink text-balance">{title}</h1>
        {info && <InfoHint label="About this page">{info}</InfoHint>}
        {badge}
      </div>

      {description && <p className="text-ink-2 -mt-0.5 text-pretty text-[14px]">{description}</p>}

      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
