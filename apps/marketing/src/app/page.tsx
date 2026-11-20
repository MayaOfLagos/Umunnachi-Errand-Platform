import Link from 'next/link';
import { ArrowRight, Bike, Clock, MapPin, Package, ShoppingBasket, Store } from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { getPublicSettings, str } from '@/lib/settings';

export const dynamic = 'force-dynamic';

/**
 * The public home. Hero (order food + groceries, send home from anywhere),
 * how it works in three steps, the villages + markets, the platform-hours
 * line, support contact. One loud thing: the orange order action.
 *
 * The order action points at the customer app through NEXT_PUBLIC_APP_URL —
 * the env the whole monorepo already uses for the customer origin — and
 * never at a hard-coded domain (F49: errand.ng is not owned). Recorded in
 * 04-FINDINGS.md: there is no customer-URL admin setting, and shipping one
 * is a supervisor call, not a Phase-0 invention.
 */

const VILLAGES = ['Ozzuh', 'Mgbuke', 'Umueze', 'Nkwelle', 'Nagbana'];
const MARKETS = ['Eke Umunnachi', 'Afor Igwe', 'Oyeagu', 'Nkwo'];

const STEPS = [
  {
    icon: ShoppingBasket,
    title: 'Pick what you need',
    body: 'Food, groceries and packages from stalls across Umunnachi.',
  },
  {
    icon: Bike,
    title: 'A rider collects it',
    body: 'The stall prepares your order and a rider picks it up.',
  },
  {
    icon: Package,
    title: 'Delivered to the door',
    body: 'Track it live until the handoff is confirmed.',
  },
];

export default async function HomePage() {
  const settings = await getPublicSettings();

  const platformOpen = str(settings['hours.platform_open']);
  const platformClose = str(settings['hours.platform_close']);
  const supportPhone = str(settings['support.phone']);
  const supportWhatsapp = str(settings['support.whatsapp']);
  const supportHours = str(settings['support.hours']);
  const supportEmail = str(settings['support.email']);

  const orderHref = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/+$/, '') || '/';

  return (
    <div className="min-h-screen bg-cream text-ink">
      <SiteHeader orderHref={orderHref} />

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-5 pb-14 pt-12 text-center md:px-8 md:pb-20 md:pt-20">
        {platformOpen && platformClose && (
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-600">
            <span className="size-2 rounded-full bg-emerald-500" />
            Open {platformOpen} – {platformClose}
          </p>
        )}
        <h1 className="font-display text-display-xl md:text-display-xl-lg font-bold tracking-tight">
          Errands and deliveries in Umunnachi
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-body text-ink-muted md:text-lg">
          Food, groceries and packages delivered around Umunnachi. Send home from anywhere in the
          world.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a
            href={orderHref}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-orange-500 px-8 text-base font-semibold text-white transition hover:bg-orange-600"
          >
            Start an order <ArrowRight className="size-5" />
          </a>
          <Link
            href="/stalls"
            className="border-ink/5 inline-flex min-h-[48px] items-center justify-center rounded-xl border bg-white px-8 text-base font-semibold text-ink transition hover:bg-cream-100"
          >
            Sell on Errand
          </Link>
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-5xl px-5 pb-14 md:px-8">
        <p className="eyebrow text-ink-faint">How it works</p>
        <h2 className="font-display text-display-lg mt-1 font-bold tracking-tight">
          Three steps, no haggling
        </h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {STEPS.map((step) => (
            <div key={step.title} className="border-ink/5 rounded-2xl border bg-white p-6">
              <span className="inline-flex size-11 items-center justify-center rounded-xl bg-orange-50">
                <step.icon className="size-5 text-orange-600" />
              </span>
              <p className="font-display text-display-sm mt-4 font-bold">{step.title}</p>
              <p className="mt-1 text-body-sm text-ink-muted">{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Where we run */}
      <section className="border-ink/5 border-t bg-white">
        <div className="mx-auto max-w-5xl px-5 py-14 md:px-8">
          <p className="eyebrow text-ink-faint">Where we run</p>
          <h2 className="font-display text-display-lg mt-1 font-bold tracking-tight">
            Five villages, four markets
          </h2>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-cream-100 p-6">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
                <MapPin className="size-4" /> Villages
              </p>
              <p className="mt-2 text-body-sm text-ink-muted">{VILLAGES.join(' · ')}</p>
            </div>
            <div className="rounded-2xl bg-cream-100 p-6">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
                <Store className="size-4" /> Markets
              </p>
              <p className="mt-2 text-body-sm text-ink-muted">{MARKETS.join(' · ')}</p>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/diaspora"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-ink px-6 text-sm font-semibold text-white transition hover:bg-ink-soft"
            >
              Sending from abroad? See Diaspora Mode
            </Link>
            <Link
              href="/riders"
              className="border-ink/5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border bg-white px-6 text-sm font-semibold text-ink transition hover:bg-cream-100"
            >
              <Clock className="size-4" /> Ride and earn
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter
        phone={supportPhone}
        whatsapp={supportWhatsapp}
        hours={supportHours}
        email={supportEmail}
      />
    </div>
  );
}
