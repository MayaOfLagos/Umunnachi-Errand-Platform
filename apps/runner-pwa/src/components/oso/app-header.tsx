import Link from 'next/link';
import type { Route } from 'next';
import { ZapIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The app header: brand tile, wordmark, and the rider's avatar.
 *
 * The first version of this shell had no header at all — "every pixel of
 * chrome is a pixel not spent on the instrument". That was the wrong trade.
 * A page that opens straight into a title with nothing above it reads as
 * unfinished, not focused; the vendor app and every driver app a rider already
 * uses put a small brand bar here, and it is what makes a screen feel like a
 * product rather than a form. 56px is the cost.
 *
 * Sticky with a blur so the brand stays put while the list scrolls under it.
 * Server-safe: the avatar takes a name, not a session.
 */
export function AppHeader({ name, className }: { name?: string | null; className?: string }) {
  const initials = toInitials(name);
  return (
    <header
      data-slot="app-header"
      className={cn(
        'bg-road/85 supports-[backdrop-filter]:bg-road/75 sticky top-0 z-30 backdrop-blur-md',
        'pt-[env(safe-area-inset-top,0px)]',
        className,
      )}
    >
      <div className="oso-column flex h-14 items-center justify-between gap-3">
        {/* Both links keep a 48px hit area (§8) — the tile and the avatar are the
            visual, the link is the target, and they do not have to be the same size. */}
        <Link
          href={'/' as Route}
          className="flex h-12 min-w-0 items-center gap-2.5 pr-2"
          aria-label="Today"
        >
          {/* Amber tile, the one place the signal colour is allowed to be decorative:
              it is the mark, and a rider spots it in a tray of icons. */}
          <span
            aria-hidden
            className="bg-signal text-signal-ink shadow-card grid size-9 shrink-0 place-items-center rounded-[11px]"
          >
            <ZapIcon className="size-5 fill-current" strokeWidth={2.25} />
          </span>
          <span className="flex min-w-0 flex-col leading-none">
            <span className="text-ink font-condensed text-[19px] font-bold tracking-tight">
              Errand
            </span>
            <span className="text-ink-3 mt-0.5 text-[11.5px] font-semibold uppercase tracking-[0.08em]">
              Runner
            </span>
          </span>
        </Link>

        <Link
          href={'/account' as Route}
          aria-label="Account"
          className="grid size-12 shrink-0 place-items-center"
        >
          <span
            aria-hidden
            className="bg-panel text-ink shadow-card grid size-11 place-items-center rounded-full text-[13px] font-bold tracking-wide"
          >
            {initials}
          </span>
        </Link>
      </div>
    </header>
  );
}

function toInitials(name?: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'R';
  return parts
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}
