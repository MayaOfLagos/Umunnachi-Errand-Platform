import Link from 'next/link';
import { ArrowRight, MapPin, User } from 'lucide-react';

/**
 * The public site's header. Glass over cream: lettermark + wordmark on the
 * left, a location pill, a pill nav, login + order on the right. Orange
 * appears once — the order action.
 *
 * The login button points at the customer app's own `/login`, so a
 * visitor's session continues where the product already handles it.
 */
export function SiteHeader({ orderHref, loginHref }: { orderHref: string; loginHref: string }) {
  return (
    <header className="border-ink/5 bg-cream/85 sticky top-0 z-40 border-b backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-5 md:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            aria-label="Errand home"
            className="flex min-h-[44px] shrink-0 items-center gap-2.5"
          >
            <span className="bg-ink font-display relative grid size-9 place-items-center rounded-xl text-[17px] font-bold text-white">
              E
              <span
                aria-hidden
                className="border-cream absolute -right-1 -top-1 size-3 rounded-full border-2 bg-orange-500"
              />
            </span>
            <span className="leading-none">
              <span className="font-display text-display-md text-ink block font-bold tracking-tight">
                Errand
              </span>
              <span className="mt-1 block text-[10.5px] font-bold uppercase tracking-[0.1em] text-emerald-600">
                Umunnachi
              </span>
            </span>
          </Link>
          <span className="border-ink/5 text-ink-muted hidden min-h-[44px] items-center gap-1.5 rounded-full border bg-white px-3.5 py-2 text-[13px] font-medium lg:inline-flex">
            <MapPin className="size-4 shrink-0 text-orange-500" aria-hidden />
            <span className="truncate">Umunnachi, Anambra</span>
          </span>
        </div>
        <nav
          className="border-ink/5 hidden items-center gap-1 rounded-full border bg-white p-1 text-sm font-semibold md:flex"
          aria-label="Primary"
        >
          <Link
            href="/stalls"
            className="text-ink-muted hover:bg-cream-100 hover:text-ink inline-flex min-h-[36px] items-center rounded-full px-3.5 transition"
          >
            Stalls
          </Link>
          <Link
            href="/riders"
            className="text-ink-muted hover:bg-cream-100 hover:text-ink inline-flex min-h-[36px] items-center rounded-full px-3.5 transition"
          >
            Riders
          </Link>
          <Link
            href="/diaspora"
            className="text-ink-muted hover:bg-cream-100 hover:text-ink inline-flex min-h-[36px] items-center rounded-full px-3.5 transition"
          >
            Diaspora
          </Link>
          <Link
            href="/referrals"
            className="text-ink-muted hover:bg-cream-100 hover:text-ink hidden min-h-[36px] items-center rounded-full px-3.5 transition lg:inline-flex"
          >
            Referrals
          </Link>
        </nav>
        <div className="flex items-center gap-1.5">
          <a
            href={loginHref}
            className="text-ink hover:bg-ink/5 inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition"
          >
            <User className="size-4" aria-hidden />
            <span className="hidden sm:inline">Log in</span>
          </a>
          <a
            href={orderHref}
            className="shadow-glow inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-orange-500 px-5 text-sm font-bold text-white transition hover:-translate-y-0.5 hover:bg-orange-600"
          >
            Order <ArrowRight className="size-4" aria-hidden />
          </a>
        </div>
      </div>
    </header>
  );
}
