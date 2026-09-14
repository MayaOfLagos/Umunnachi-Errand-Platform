import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRight } from 'lucide-react';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  action?: { label: string; href: Route };
  right?: ReactNode;
}

export function SectionHeader({ title, subtitle, action, right }: SectionHeaderProps) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h2 className="font-display text-display-lg text-ink md:text-display-lg-lg font-bold">
          {title}
        </h2>
        {subtitle && <p className="text-body-sm text-ink-muted mt-0.5">{subtitle}</p>}
      </div>
      {action && (
        <Link
          href={action.href}
          // `shrink-0 whitespace-nowrap`: at 320px "See all" was breaking after
          // "See" and taking the chevron with it.
          className="text-body-sm -my-2 flex min-h-11 shrink-0 items-center gap-0.5 whitespace-nowrap py-2 font-semibold text-orange-600 hover:text-orange-700"
        >
          {action.label}
          <ChevronRight className="h-4 w-4" />
        </Link>
      )}
      {right}
    </div>
  );
}
