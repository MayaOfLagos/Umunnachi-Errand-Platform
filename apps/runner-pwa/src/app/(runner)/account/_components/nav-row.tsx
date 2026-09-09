import Link from 'next/link';
import type { Route } from 'next';
import type { ReactNode } from 'react';
import { ChevronRightIcon, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * One row in the Account hub's "links onward" list: an icon, a label, a line
 * of live status, and a chevron. The whole row is the tap target — a rider
 * should not have to land a thumb on the label text specifically.
 */
export function NavRow({
  href,
  icon: Icon,
  label,
  meta,
  tone = 'quiet',
}: {
  href: Route;
  icon: LucideIcon;
  label: string;
  meta?: ReactNode;
  /** `stop` draws the eye to a row that needs attention — changes requested, suspended. */
  tone?: 'quiet' | 'stop';
}) {
  return (
    <Link
      href={href}
      className="hover:bg-panel-2 active:bg-panel-2 flex min-h-14 items-center gap-3 px-4 py-3 transition-colors"
    >
      <span className="bg-panel-2 text-ink-2 grid size-10 shrink-0 place-items-center rounded-full">
        <Icon className="size-[18px]" strokeWidth={2} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="text-ink block text-[15px] font-semibold">{label}</span>
        {meta && (
          <span
            className={cn(
              'block text-[13px]',
              tone === 'stop' ? 'text-stop-ink font-medium' : 'text-ink-2',
            )}
          >
            {meta}
          </span>
        )}
      </span>
      <ChevronRightIcon className="text-ink-3 size-5 shrink-0" strokeWidth={2} aria-hidden />
    </Link>
  );
}
