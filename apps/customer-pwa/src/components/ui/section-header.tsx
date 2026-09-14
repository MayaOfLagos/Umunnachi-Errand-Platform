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
        <h2 className="font-display text-display-lg font-bold text-ink md:text-display-lg-lg">{title}</h2>
        {subtitle && <p className="mt-0.5 text-body-sm text-ink-muted">{subtitle}</p>}
      </div>
      {action && (
        <Link
          href={action.href}
          // `shrink-0 whitespace-nowrap`: at 320px "See all" was breaking after
          // "See" and taking the chevron with it.
          className="flex shrink-0 items-center gap-0.5 whitespace-nowrap text-body-sm font-semibold text-orange-600 hover:text-orange-700"
        >
          {action.label}
          <ChevronRight className="h-4 w-4" />
        </Link>
      )}
      {right}
    </div>
  );
}
