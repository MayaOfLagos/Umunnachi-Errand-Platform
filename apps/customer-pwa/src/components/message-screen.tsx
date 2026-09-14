import type { ReactNode } from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';

/**
 * The shell the three dead-end screens share: `not-found`, the segment's
 * `error` boundary, and the root `not-found` that catches a URL matching no
 * route at all.
 *
 * They were three hand-built pages with the same shape and three different
 * type scales — `error.tsx` was drawn in `text-2xl` and `text-sm`, which are
 * in no part of `01-DESIGN.md`. A customer who hits two of them in one session
 * should not be able to tell they were built by different hands, so the icon
 * tile, the title, the body and the row of actions are decided once here.
 *
 * Every one of them offers a way out. A dead end with nothing to tap is how an
 * app loses somebody who only wanted to buy bread.
 */
export function MessageScreen({
  icon: Icon,
  title,
  children,
  actions,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-2xl px-5 py-16 text-center md:px-8">
      <div className="bg-cream-100 text-ink-faint mx-auto grid h-20 w-20 place-items-center rounded-3xl">
        <Icon className="h-9 w-9" strokeWidth={1.5} aria-hidden="true" />
      </div>
      <h1 className="font-display text-display-xl text-ink mt-4 font-bold">{title}</h1>
      <p className="text-body text-ink-muted mx-auto mt-2 max-w-sm">{children}</p>
      <div className="mt-7 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
        {actions}
      </div>
    </div>
  );
}

/** The loud way out. 44px tall, full width on a phone, sized to its words above `sm`. */
export function MessageAction({ href, children }: { href: Route; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-body shadow-glow inline-flex h-11 w-full items-center justify-center rounded-xl bg-orange-500 px-5 font-semibold text-white transition active:scale-[0.98] sm:w-auto"
    >
      {children}
    </Link>
  );
}

/** The quiet one beside it. */
export function MessageActionQuiet({ href, children }: { href: Route; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-body border-ink/10 text-ink-soft inline-flex h-11 w-full items-center justify-center rounded-xl border bg-white px-5 font-semibold transition active:scale-[0.98] sm:w-auto"
    >
      {children}
    </Link>
  );
}
