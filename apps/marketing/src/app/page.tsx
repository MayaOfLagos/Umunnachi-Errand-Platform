import Link from 'next/link';
import {
  ArrowRight,
  BadgePercent,
  Bike,
  Clock,
  Gift,
  Globe2,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  ShoppingBasket,
  Store,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { Reveal } from '@/components/reveal';
import { FaqAccordion } from '@/components/faq-accordion';
import { HeroSearch } from '@/components/hero-search';
import { formatPhone, telHref, whatsappHref } from '@/lib/apply-links';
import { getPublicSettings, str } from '@/lib/settings';

export const dynamic = 'force-dynamic';

/**
 * The public home. A Glovo-style landing on the customer design system:
 * jumbotron hero with live search, category tiles, coverage marquee,
 * three-step how-it-works, diaspora band, earn band, about, FAQs,
 * closing action — all revealed on scroll.
 *
 * Data rules are unchanged: every number is a setting at render time
 * (hours, support contacts, referral rewards), the order/search actions
 * point at the customer app origin through NEXT_PUBLIC_APP_URL (F49:
 * errand.ng is not owned), and delivery fees are never stated.
 */

const VILLAGES = ['Ozzuh', 'Mgbuke', 'Umueze', 'Nkwelle', 'Nagbana'];
const MARKETS = ['Eke Umunnachi', 'Afor Igwe', 'Oyeagu', 'Nkwo'];
const COVERAGE_LOOP = [...VILLAGES, ...MARKETS];

const HOW_IT_WORKS = [
  {
    icon: ShoppingBasket,
    step: 'Step 1',
    title: 'Pick what you need',
    body: 'Food, groceries and packages from stalls across Umunnachi — or send an errand anywhere in town.',
  },
  {
    icon: Bike,
    step: 'Step 2',
    title: 'A rider collects it',
    body: 'The stall prepares your order and a rider picks it up, calling on arrival.',
  },
  {
    icon: Package,
    step: 'Step 3',
    title: 'Delivered to the door',
    body: 'Track it live until the handoff is confirmed with a one-time code.',
  },
];

const CATEGORIES = [
  {
    icon: UtensilsCrossed,
    title: 'Food',
    body: 'Cooked meals and kitchens around town.',
  },
  {
    icon: ShoppingBasket,
    title: 'Groceries',
    body: 'Market lists and provisions, shopped for you.',
  },
  {
    icon: Store,
    title: 'Stalls',
    body: 'Shops and traders across the four markets.',
  },
  {
    icon: Package,
    title: 'Errands',
    body: 'Pickups, drop-offs and anything in between.',
  },
];

const FAQS = [
  {
    question: 'Where does Errand deliver?',
    answer:
      'We run inside Umunnachi — the five villages (Ozzuh, Mgbuke, Umueze, Nkwelle, Nagbana) and the four markets (Eke Umunnachi, Afor Igwe, Oyeagu, Nkwo). Orders beyond the service area never reach a rider.',
  },
  {
    question: 'How do I pay?',
    answer:
      'Pay at checkout with your card or bank transfer, or from your Errand wallet. Delivery fees are shown before you confirm — nothing is added later.',
  },
  {
    question: 'How does diaspora ordering work?',
    answer:
      'You order and pay from wherever you are; your family in Umunnachi receives at the door and confirms with a one-time code. A receipt with the delivery details lands on your WhatsApp.',
  },
  {
    question: 'How do I track my order?',
    answer:
      'Every order carries a live trail: confirmed, prepared, picked up, on the way, delivered. Your recipient confirms the handoff with a code, so a stranger can never collect it.',
  },
  {
    question: 'I have a stall — how do I join?',
    answer:
      'Apply on WhatsApp from the Stalls page. Tell us your stall, show us the shop, verify a bank account in your name — and your food reaches the whole of Umunnachi without you leaving the market.',
  },
  {
    question: 'How do I become a rider?',
    answer:
      'Apply on WhatsApp from the Riders page. You need an ID, a guarantor in Umunnachi, a valid rider’s licence, your bike and plate number, and a bank account you verify yourself.',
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

  const appOrigin = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/+$/, '') || '/';
  const loginHref = appOrigin === '/' ? '/login' : `${appOrigin}/login`;
  const searchAction = appOrigin === '/' ? '/search' : `${appOrigin}/search`;
  const callHref = telHref(supportPhone);
  const contactHref = whatsappHref(supportWhatsapp ?? '', 'Hello Errand, I need some help.');

  return (
    <div className="bg-cream text-ink min-h-screen">
      <SiteHeader orderHref={appOrigin} loginHref={loginHref} />

      {/* Hero — jumbotron with live search + floating order cards */}
      <section className="mx-auto max-w-6xl px-5 pt-6 md:px-8 md:pt-10">
        <div className="animate-pop-in grain bg-ink relative overflow-hidden rounded-[28px] px-5 pb-10 pt-10 text-white md:px-12 md:pb-14 md:pt-14">
          <div aria-hidden className="hero-grid pointer-events-none absolute inset-0" />
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-orange-500/30 blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-28 -left-20 size-80 rounded-full bg-emerald-500/20 blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-0 h-px w-2/3 -translate-x-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent"
          />
          <div className="relative grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <p className="animate-pop-in pop-1">
                {platformOpen && platformClose ? (
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white/90 backdrop-blur">
                    <span className="relative flex size-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
                    </span>
                    Open {platformOpen} – {platformClose}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white/90 backdrop-blur">
                    <MapPin className="size-3.5 text-orange-400" aria-hidden />
                    Umunnachi · Anambra
                  </span>
                )}
              </p>
              <h1 className="animate-pop-in pop-2 font-display text-display-2xl md:text-display-2xl-lg mt-5 font-bold tracking-tight">
                Errands and deliveries in{' '}
                <span className="relative inline-block text-orange-400">
                  Umunnachi
                  <svg
                    aria-hidden
                    viewBox="0 0 220 12"
                    preserveAspectRatio="none"
                    className="absolute -bottom-1 left-0 h-2.5 w-full text-orange-500"
                  >
                    <path
                      d="M3 9 C 60 2, 160 2, 217 7"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </h1>
              <p className="animate-pop-in pop-3 text-body md:text-body-lg mt-5 max-w-xl text-white/70">
                Food, groceries and packages delivered around town. Send home from anywhere in the
                world.
              </p>
              <div className="animate-pop-in pop-4 mt-7 max-w-xl">
                <HeroSearch action={searchAction} />
                <p className="text-body-sm mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-white/55">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="size-4" aria-hidden /> Live tracking
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Bike className="size-4" aria-hidden /> Riders nearby
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Wallet className="size-4" aria-hidden /> Wallet &amp; card
                  </span>
                </p>
              </div>
            </div>
            {/* Floating mock order cards — decorative, no live data */}
            <div aria-hidden className="relative hidden h-80 lg:block">
              <div className="animate-float text-ink shadow-float ring-ink/5 absolute left-2 top-2 w-64 rotate-[-2deg] rounded-2xl bg-white p-4 ring-1">
                <p className="text-ink-soft flex items-center gap-2 text-xs font-semibold">
                  <span className="inline-flex size-8 items-center justify-center rounded-xl bg-orange-500">
                    <ShoppingBasket className="size-4 text-white" />
                  </span>
                  Order confirmed
                  <span className="text-caption ml-auto font-bold text-emerald-600">now</span>
                </p>
                <p className="font-display text-display-sm mt-3 font-bold">Jollof + chicken</p>
                <p className="text-caption text-ink-faint mt-0.5">Eke Umunnachi</p>
                <div className="bg-cream-200 mt-3 h-1.5 overflow-hidden rounded-full">
                  <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-orange-400 to-orange-500" />
                </div>
                <p className="text-caption mt-2 font-semibold text-orange-600">
                  Rider is on the way
                </p>
              </div>
              <div className="animate-float-slow text-ink shadow-float ring-ink/5 absolute bottom-2 right-2 w-60 rotate-[2deg] rounded-2xl bg-white p-4 ring-1">
                <p className="text-ink-soft flex items-center gap-2 text-xs font-semibold">
                  <span className="inline-flex size-8 items-center justify-center rounded-xl bg-emerald-500">
                    <Globe2 className="size-4 text-white" />
                  </span>
                  Diaspora delivery
                </p>
                <p className="font-display text-display-sm mt-3 font-bold">Care package home</p>
                <p className="text-caption text-ink-faint mt-0.5">Mama Ngozi · confirmed</p>
                <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-600">
                  <Package className="size-3.5" /> Handoff code verified
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Categories */}
      <section className="mx-auto max-w-6xl px-5 pt-16 md:px-8 md:pt-20">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow-dot text-orange-600">What you can order</p>
              <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
                One app, the whole market
              </h2>
            </div>
            <a
              href={appOrigin}
              className="text-ink group inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold transition hover:text-orange-600"
            >
              Start an order
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </a>
          </div>
        </Reveal>
        <div className="mt-6 grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
          {CATEGORIES.map((cat, i) => (
            <Reveal key={cat.title} delay={(i % 4) * 90}>
              <a
                href={appOrigin}
                className="border-ink/5 shadow-card hover:shadow-float group relative block h-full overflow-hidden rounded-3xl border bg-white p-5 transition duration-300 hover:-translate-y-1.5 md:p-6"
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gradient-to-r from-orange-400 to-orange-600 transition-transform duration-300 group-hover:scale-x-100"
                />
                <span className="flex items-start justify-between">
                  <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-50 to-orange-100 ring-1 ring-orange-500/10 transition duration-300 group-hover:from-orange-500 group-hover:to-orange-600">
                    <cat.icon className="size-5 text-orange-600 transition group-hover:text-white" />
                  </span>
                  <span className="font-display text-caption text-ink-faint/60 font-bold">
                    0{i + 1}
                  </span>
                </span>
                <p className="font-display text-display-sm mt-4 font-bold">{cat.title}</p>
                <p className="text-body-sm text-ink-muted mt-1">{cat.body}</p>
                <span className="text-body-sm mt-4 inline-flex items-center gap-1 font-bold text-orange-600">
                  Order now
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                </span>
              </a>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Coverage marquee */}
      <section
        id="coverage"
        className="border-ink/5 mt-16 scroll-mt-20 border-y bg-white py-12 md:mt-20 md:py-16"
      >
        <div className="mx-auto max-w-6xl px-5 md:px-8">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="eyebrow-dot text-orange-600">Where we run</p>
                <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
                  Five villages, four markets
                </h2>
              </div>
              <p className="text-body-sm text-ink-muted font-semibold">
                {COVERAGE_LOOP.length} stops · one network
              </p>
            </div>
          </Reveal>
        </div>
        <Reveal delay={120}>
          <div className="marquee-mask relative mt-7 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
            <div className="animate-marquee flex w-max gap-3 pr-3">
              {[...COVERAGE_LOOP, ...COVERAGE_LOOP].map((place, i) => (
                <span
                  key={`${place}-${i}`}
                  aria-hidden={i >= COVERAGE_LOOP.length}
                  className="border-ink/5 bg-cream text-ink-soft shadow-soft hover:text-ink inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-2.5 text-sm font-semibold transition hover:border-orange-500/30"
                >
                  <MapPin className="size-4 text-orange-500" aria-hidden />
                  {place}
                </span>
              ))}
            </div>
          </div>
        </Reveal>
        <div className="mx-auto max-w-6xl px-5 md:px-8">
          <Reveal delay={180}>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/diaspora"
                className="bg-ink hover:shadow-float inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-7 text-sm font-bold text-white transition hover:-translate-y-0.5"
              >
                Sending from abroad? See Diaspora Mode <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/riders"
                className="border-ink/10 text-ink hover:border-ink/20 hover:shadow-soft inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border bg-white px-7 text-sm font-bold transition hover:-translate-y-0.5"
              >
                <Clock className="size-4" /> Ride and earn
              </Link>
            </div>
          </Reveal>
        </div>
      </section>

      {/* How it works */}
      <section
        id="how-it-works"
        className="mx-auto max-w-6xl scroll-mt-20 px-5 pt-16 md:px-8 md:pt-20"
      >
        <Reveal>
          <p className="eyebrow-dot text-orange-600">How it works</p>
          <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
            Three steps, no haggling
          </h2>
        </Reveal>
        <div className="relative mt-8 grid gap-3 sm:grid-cols-3 md:gap-4">
          <div
            aria-hidden
            className="absolute left-0 right-0 top-12 hidden border-t-2 border-dashed border-orange-500/25 sm:block"
          />
          {HOW_IT_WORKS.map((step, i) => (
            <Reveal key={step.title} delay={i * 120} className="relative">
              <div className="border-ink/5 shadow-card hover:shadow-float relative h-full overflow-hidden rounded-3xl border bg-white p-6 transition duration-300 hover:-translate-y-1.5 md:p-7">
                <span
                  aria-hidden
                  className="font-display text-cream-200 pointer-events-none absolute -right-1 -top-3 text-[72px] font-bold leading-none"
                >
                  {i + 1}
                </span>
                <span className="bg-ink shadow-soft relative inline-flex size-12 items-center justify-center rounded-2xl text-white">
                  <step.icon className="size-5" />
                </span>
                <p className="text-caption mt-5 font-bold uppercase tracking-[0.08em] text-orange-600">
                  {step.step}
                </p>
                <p className="font-display text-display-md mt-1 font-bold">{step.title}</p>
                <p className="text-body-sm text-ink-muted mt-2 leading-relaxed">{step.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Diaspora band */}
      <section className="mx-auto max-w-6xl px-5 pt-16 md:px-8 md:pt-20">
        <Reveal>
          <div className="grain from-diaspora-from via-diaspora-via to-diaspora-to shadow-float relative overflow-hidden rounded-[28px] bg-gradient-to-br px-5 py-10 text-white md:px-12 md:py-14">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-20 -top-20 size-72 rounded-full bg-white/15 blur-3xl"
            />
            <div
              aria-hidden
              className="bg-ink/30 pointer-events-none absolute -bottom-24 -left-16 size-72 rounded-full blur-3xl"
            />
            <div className="relative grid items-center gap-8 lg:grid-cols-[1.1fr_0.9fr]">
              <div>
                <p className="eyebrow text-white/60">Diaspora mode</p>
                <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
                  Send home from anywhere
                </h2>
                <p className="text-body mt-3 max-w-lg text-white/80">
                  You order and pay from abroad; your family receives at the door in Umunnachi and
                  confirms with a one-time code. A receipt lands on your WhatsApp the moment it
                  lands.
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <a
                    href={appOrigin}
                    className="text-ink shadow-float hover:bg-cream-100 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-white px-8 text-base font-bold transition hover:-translate-y-0.5"
                  >
                    Start an order <ArrowRight className="size-5" />
                  </a>
                  <Link
                    href="/diaspora"
                    className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-white/30 px-8 text-base font-semibold text-white transition hover:bg-white/10"
                  >
                    How diaspora works
                  </Link>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                <div className="rounded-2xl border border-white/20 bg-white/10 p-5 backdrop-blur-md">
                  <p className="text-caption inline-flex rounded-full bg-white/20 px-3 py-1 font-bold tracking-wide">
                    YOU PAY
                  </p>
                  <p className="font-display text-display-sm mt-3 font-bold">
                    From wherever you are
                  </p>
                  <p className="text-body-sm mt-1 text-white/75">
                    Your family pays nothing — not for the food, not for the delivery.
                  </p>
                </div>
                <div className="text-ink shadow-float rounded-2xl bg-white p-5">
                  <p className="text-caption text-diaspora-via inline-flex rounded-full bg-purple-50 px-3 py-1 font-bold tracking-wide">
                    RECIPIENT RECEIVES
                  </p>
                  <p className="font-display text-display-sm mt-3 font-bold">
                    At their door in Umunnachi
                  </p>
                  <p className="text-body-sm text-ink-muted mt-1">
                    No account, no payment, nothing to set up — just a code.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Earn band — stalls + riders */}
      <section className="mx-auto max-w-6xl px-5 pt-16 md:px-8 md:pt-20">
        <Reveal>
          <p className="eyebrow-dot text-orange-600">Earn with Errand</p>
          <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
            Sell your food. Ride your bike.
          </h2>
        </Reveal>
        <div className="mt-8 grid gap-3 md:grid-cols-2 md:gap-4">
          <Reveal delay={0}>
            <div className="hover:shadow-float relative flex h-full flex-col overflow-hidden rounded-[28px] border border-emerald-500/15 bg-gradient-to-b from-emerald-50 to-white p-6 transition duration-300 hover:-translate-y-1.5 md:p-8">
              <span className="shadow-soft inline-flex size-12 items-center justify-center rounded-2xl bg-emerald-500 text-white">
                <Store className="size-5" />
              </span>
              <p className="font-display text-display-lg mt-5 font-bold tracking-tight">
                Have a stall or kitchen?
              </p>
              <p className="text-body-sm text-ink-muted mt-2 leading-relaxed">
                Your food reaches the whole of Umunnachi without you leaving the market. Orders come
                to your phone, a rider collects, and the money lands in your wallet the same day.
              </p>
              <Link
                href="/stalls"
                className="mt-6 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-emerald-500 px-8 text-base font-bold text-white transition hover:-translate-y-0.5 hover:bg-emerald-600 md:self-start"
              >
                Sell on Errand <ArrowRight className="size-5" />
              </Link>
            </div>
          </Reveal>
          <Reveal delay={120}>
            <div className="grain bg-ink hover:shadow-float relative flex h-full flex-col overflow-hidden rounded-[28px] p-6 text-white transition duration-300 hover:-translate-y-1.5 md:p-8">
              <div
                aria-hidden
                className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-orange-500/25 blur-3xl"
              />
              <span className="relative inline-flex size-12 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15">
                <Bike className="size-5 text-orange-400" />
              </span>
              <p className="font-display text-display-lg relative mt-5 font-bold tracking-tight">
                Have a bike?
              </p>
              <p className="text-body-sm relative mt-2 leading-relaxed text-white/70">
                Deliver food, groceries and packages on your own hours. Paid per delivery — and
                every kobo of every tip is yours, in full.
              </p>
              <Link
                href="/riders"
                className="shadow-glow relative mt-6 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-orange-500 px-8 text-base font-bold text-white transition hover:-translate-y-0.5 hover:bg-orange-600 md:self-start"
              >
                Ride and earn <ArrowRight className="size-5" />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Referrals teaser — only when the programme is actually on */}
      {settings['referral.enabled'] === true && (
        <section className="mx-auto max-w-6xl px-5 pt-16 md:px-8 md:pt-20">
          <Reveal>
            <div className="border-ink/5 shadow-card relative flex flex-col items-start gap-5 overflow-hidden rounded-[28px] border bg-white p-6 sm:flex-row sm:items-center md:p-8">
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-400 via-orange-500 to-emerald-500"
              />
              <span className="shadow-glow inline-flex size-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 text-white">
                <Gift className="size-6" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-display-md font-bold">
                  Invite a friend, you both earn
                </p>
                <p className="text-body-sm text-ink-muted mt-1">
                  Share Errand on WhatsApp. When their first order lands, credit lands in both
                  wallets.
                </p>
              </div>
              <Link
                href="/referrals"
                className="bg-ink hover:shadow-float inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-full px-8 text-base font-bold text-white transition hover:-translate-y-0.5"
              >
                See referrals <ArrowRight className="size-5" />
              </Link>
            </div>
          </Reveal>
        </section>
      )}

      {/* About */}
      <section className="mx-auto max-w-6xl px-5 pt-16 md:px-8 md:pt-20">
        <div className="grid items-start gap-8 lg:grid-cols-2">
          <Reveal>
            <div>
              <p className="eyebrow-dot text-orange-600">About us</p>
              <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
                Built for Umunnachi, by people who know it
              </h2>
              <p className="text-body text-ink-muted mt-4 leading-relaxed">
                Errand started with a simple observation: the food, the markets and the riders are
                already here — they just needed one place to meet. So we built the meeting place:
                stalls list what they sell, riders carry it across town, and families — here or
                abroad — order with confidence.
              </p>
              <p className="text-body text-ink-muted mt-3 leading-relaxed">
                Every handoff is confirmed with a one-time code, every rider is verified with a
                guarantor in town, and every support message reaches a human who knows these roads.
              </p>
              <div className="divide-ink/5 border-ink/5 shadow-card mt-8 grid grid-cols-3 divide-x rounded-3xl border bg-white">
                {[
                  { value: '5', label: 'Villages covered' },
                  { value: '4', label: 'Markets served' },
                  { value: '1', label: 'Code per handoff' },
                ].map((stat) => (
                  <div key={stat.label} className="p-4 text-center md:p-6">
                    <p className="font-display text-display-xl md:text-display-xl-lg font-bold tabular-nums text-orange-600">
                      {stat.value}
                    </p>
                    <p className="text-caption text-ink-muted mt-1 font-medium">{stat.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
          <Reveal delay={140}>
            <div className="border-ink/5 shadow-card rounded-[28px] border bg-white p-6 md:p-8">
              <p className="text-ink-soft flex items-center gap-2 text-sm font-bold">
                <span className="inline-flex size-8 items-center justify-center rounded-xl bg-orange-500">
                  <BadgePercent className="size-4 text-white" />
                </span>
                Fair by design
              </p>
              <ul className="mt-6 space-y-5">
                {[
                  {
                    title: 'Stalls keep what they earn',
                    body: 'A share is taken on delivered orders only — nothing on cancelled or unsold items.',
                  },
                  {
                    title: 'Riders keep every tip',
                    body: 'Tips are never a lever the platform can touch. All of every tip reaches the rider.',
                  },
                  {
                    title: 'Prices that update themselves',
                    body: 'Fees, rewards and hours live in the admin’s settings, not in our copy — so what you read here is always current.',
                  },
                ].map((row) => (
                  <li key={row.title} className="flex gap-3">
                    <span className="mt-2 size-2 shrink-0 rounded-full bg-emerald-500" />
                    <div>
                      <p className="font-display text-display-sm font-bold">{row.title}</p>
                      <p className="text-body-sm text-ink-muted mt-1 leading-relaxed">{row.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </section>

      {/* FAQs */}
      <section id="faq" className="mx-auto max-w-6xl scroll-mt-20 px-5 pt-16 md:px-8 md:pt-20">
        <Reveal>
          <div className="mx-auto max-w-2xl text-center">
            <p className="eyebrow-dot justify-center text-orange-600">FAQs</p>
            <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
              Questions, answered
            </h2>
          </div>
        </Reveal>
        <Reveal delay={100}>
          <div className="mx-auto mt-8 max-w-3xl">
            <FaqAccordion items={FAQS} />
          </div>
        </Reveal>
      </section>

      {/* Closing action */}
      <section className="mx-auto max-w-6xl px-5 py-16 md:px-8 md:py-20">
        <Reveal>
          <div className="grain shadow-glow relative overflow-hidden rounded-[28px] bg-orange-500 px-5 py-12 text-center text-white md:py-16">
            <div
              aria-hidden
              className="hero-grid pointer-events-none absolute inset-0 opacity-60"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -left-20 -top-20 size-72 rounded-full bg-white/20 blur-3xl"
            />
            <div
              aria-hidden
              className="bg-ink/20 pointer-events-none absolute -bottom-24 -right-16 size-72 rounded-full blur-3xl"
            />
            <div className="relative">
              <p className="eyebrow-dot justify-center text-white/70">Hungry right now?</p>
              <h2 className="font-display text-display-xl md:text-display-2xl-lg mx-auto mt-2 max-w-2xl font-bold tracking-tight">
                Send it home. The rider is already nearby.
              </h2>
              <p className="text-body mx-auto mt-4 max-w-lg text-white/85">
                Order food, groceries and packages across Umunnachi — or send one home from wherever
                you are.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <a
                  href={appOrigin}
                  className="text-ink shadow-float hover:bg-cream-100 inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-white px-9 text-base font-bold transition hover:-translate-y-0.5"
                >
                  Start an order <ArrowRight className="size-5" />
                </a>
                {contactHref && (
                  <a
                    href={contactHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full border border-white/40 px-8 text-base font-semibold text-white transition hover:bg-white/10"
                  >
                    <MessageCircle className="size-5" /> WhatsApp us
                  </a>
                )}
                {callHref && (
                  <a
                    href={callHref}
                    className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full border border-white/40 px-8 text-base font-semibold text-white transition hover:bg-white/10"
                  >
                    <Phone className="size-5" /> Call {formatPhone(supportPhone)}
                  </a>
                )}
              </div>
            </div>
          </div>
        </Reveal>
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
