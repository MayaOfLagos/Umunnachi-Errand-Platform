import Link from 'next/link';

/**
 * The public site's header. Wordmark + Umunnachi pill + three audience links
 * + the order action. Orange appears once — the order action — and nowhere else.
 */
export function SiteHeader({ orderHref }: { orderHref: string }) {
  return (
    <header className="border-ink/5 sticky top-0 z-40 border-b bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3 md:px-8">
        <Link href="/" className="flex min-h-[44px] items-center gap-2">
          <span className="font-display text-display-md font-bold tracking-tight text-ink">
            Errand
          </span>
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-600">
            Umunnachi
          </span>
        </Link>
        <nav className="flex items-center gap-1 text-sm font-medium sm:gap-2">
          <Link
            href="/stalls"
            className="hidden min-h-[44px] items-center px-3 text-ink-muted hover:text-ink sm:inline-flex"
          >
            Stalls
          </Link>
          <Link
            href="/riders"
            className="hidden min-h-[44px] items-center px-3 text-ink-muted hover:text-ink sm:inline-flex"
          >
            Riders
          </Link>
          <Link
            href="/diaspora"
            className="hidden min-h-[44px] items-center px-3 text-ink-muted hover:text-ink sm:inline-flex"
          >
            Diaspora
          </Link>
          <a
            href={orderHref}
            className="inline-flex min-h-[44px] items-center rounded-xl bg-orange-500 px-5 font-semibold text-white transition hover:bg-orange-600"
          >
            Order
          </a>
        </nav>
      </div>
    </header>
  );
}
