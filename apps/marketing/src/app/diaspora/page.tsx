import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, Bike, CreditCard, Globe2, MessageCircle, ShieldCheck } from 'lucide-react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { Reveal } from '@/components/reveal';
import { featureOn, getPublicSettings, str } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Diaspora — Send home from anywhere | Errand',
  description:
    'Order food, groceries and packages for family in Umunnachi, pay from abroad, and know the moment it lands.',
};

/**
 * Diaspora mode in public words. You pay from wherever you are; your family
 * in Umunnachi receives at the door and confirms with a one-time code, and
 * the receipt lands on your WhatsApp.
 *
 * Gated on `features.diaspora_mode`: off draws the section absent (a 404),
 * never an apology page. Every number on the page is a setting; a missing
 * support contact hides its action, the Phase-0 rule.
 */

const STEPS = [
  {
    icon: CreditCard,
    title: 'You order and pay from abroad',
    body: 'Pick food, groceries or a package and pay at checkout. The order is tagged for your recipient — they pay nothing.',
  },
  {
    icon: Bike,
    title: 'A rider delivers it home',
    body: 'The stall prepares it and a rider carries it to your family in Umunnachi, calling them on arrival.',
  },
  {
    icon: ShieldCheck,
    title: 'They confirm, you get the receipt',
    body: 'Your recipient confirms the handoff with a one-time code, and a receipt with the delivery details lands on your WhatsApp.',
  },
];

export default async function DiasporaPage() {
  const settings = await getPublicSettings();

  if (!featureOn(settings, 'features.diaspora_mode')) notFound();

  const supportPhone = str(settings['support.phone']);
  const supportWhatsapp = str(settings['support.whatsapp']);
  const supportHours = str(settings['support.hours']);
  const supportEmail = str(settings['support.email']);

  const orderHref = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/+$/, '') || '/';
  const loginHref = orderHref === '/' ? '/login' : `${orderHref}/login`;

  return (
    <div className="bg-cream text-ink min-h-screen">
      <SiteHeader orderHref={orderHref} loginHref={loginHref} />

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-5 pb-12 pt-12 text-center md:px-8 md:pb-14 md:pt-16">
        <Reveal>
          <p className="border-diaspora-via/20 from-diaspora-from/10 via-diaspora-via/10 to-diaspora-to/10 text-diaspora-via inline-flex items-center gap-2 rounded-full border bg-gradient-to-r px-4 py-1.5 text-xs font-bold">
            <Globe2 className="size-4" aria-hidden />
            Diaspora mode
          </p>
          <h1 className="font-display text-display-2xl md:text-display-2xl-lg mx-auto mt-4 max-w-3xl font-bold tracking-tight">
            Send home from{' '}
            <span className="from-diaspora-from via-diaspora-via to-diaspora-to bg-gradient-to-r bg-clip-text text-transparent">
              anywhere
            </span>
          </h1>
          <p className="text-body text-ink-muted md:text-body-lg mx-auto mt-4 max-w-2xl">
            Order food, groceries and packages for family in Umunnachi, pay from abroad, and know
            the moment it lands.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a
              href={orderHref}
              className="bg-ink hover:shadow-float inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full px-9 text-base font-bold text-white transition hover:-translate-y-0.5"
            >
              Start an order <ArrowRight className="size-5" />
            </a>
            <Link
              href="#how-it-works"
              className="border-ink/10 text-ink hover:border-ink/20 hover:shadow-soft inline-flex min-h-[52px] items-center justify-center rounded-full border bg-white px-9 text-base font-bold transition hover:-translate-y-0.5"
            >
              See how it works
            </Link>
          </div>
        </Reveal>
      </section>

      {/* The split: you pay, they receive. The one place the diaspora
          gradient is allowed — payer/recipient, nowhere else. */}
      <section className="mx-auto max-w-5xl px-5 pb-14 md:px-8">
        <Reveal>
          <div className="grain from-diaspora-from via-diaspora-via to-diaspora-to shadow-float relative overflow-hidden rounded-[28px] bg-gradient-to-br p-6 text-white md:p-10">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-20 -top-20 size-72 rounded-full bg-white/15 blur-3xl"
            />
            <div className="relative">
              <h2 className="font-display text-display-lg md:text-display-xl font-bold tracking-tight">
                You pay. They receive.
              </h2>
              <p className="text-body-sm mt-2 max-w-xl text-white/85">
                One order, two sides of the world. Your family pays nothing — not for the food, not
                for the delivery.
              </p>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-white/20 bg-white/10 p-6 backdrop-blur-md">
                  <p className="text-caption inline-flex rounded-full bg-white/20 px-3 py-1 font-bold tracking-wide">
                    YOU PAY
                  </p>
                  <p className="font-display text-display-sm mt-3 font-bold">
                    From wherever you are
                  </p>
                  <p className="text-body-sm mt-1 text-white/80">
                    You place the order and pay for it at checkout. The money never leaves your
                    hands until the food is in theirs.
                  </p>
                </div>
                <div className="text-ink shadow-float rounded-2xl bg-white p-6">
                  <p className="text-caption text-diaspora-via inline-flex rounded-full bg-purple-50 px-3 py-1 font-bold tracking-wide">
                    RECIPIENT RECEIVES
                  </p>
                  <p className="font-display text-display-sm mt-3 font-bold">
                    At their door in Umunnachi
                  </p>
                  <p className="text-body-sm text-ink-muted mt-1">
                    Your family receives the order at home and confirms it with a one-time code. No
                    account, no payment, nothing to set up.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mx-auto max-w-5xl scroll-mt-20 px-5 pb-14 md:px-8">
        <Reveal>
          <p className="eyebrow-dot text-diaspora-via">How it works</p>
          <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
            Three steps across the distance
          </h2>
        </Reveal>
        <div className="relative mt-8 grid gap-3 sm:grid-cols-3 md:gap-4">
          <div
            aria-hidden
            className="border-diaspora-via/25 absolute left-0 right-0 top-12 hidden border-t-2 border-dashed sm:block"
          />
          {STEPS.map((step, i) => (
            <Reveal key={step.title} delay={i * 120} className="relative">
              <div className="border-ink/5 shadow-card hover:shadow-float relative h-full overflow-hidden rounded-3xl border bg-white p-6 transition duration-300 hover:-translate-y-1.5">
                <span
                  aria-hidden
                  className="font-display text-cream-200 pointer-events-none absolute -right-1 -top-3 text-[72px] font-bold leading-none"
                >
                  {i + 1}
                </span>
                <span className="from-diaspora-from to-diaspora-via shadow-soft relative inline-flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white">
                  <step.icon className="size-5" />
                </span>
                <p className="font-display text-display-sm relative mt-5 font-bold">{step.title}</p>
                <p className="text-body-sm text-ink-muted relative mt-2 leading-relaxed">
                  {step.body}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Receipt + tracking */}
      <section className="border-ink/5 border-t bg-white">
        <div className="mx-auto max-w-5xl px-5 py-14 md:px-8 md:py-16">
          <Reveal>
            <div className="bg-ink relative overflow-hidden rounded-[28px] p-6 text-white md:p-10">
              <div
                aria-hidden
                className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-emerald-500/25 blur-3xl"
              />
              <p className="relative flex items-center gap-2 text-sm font-bold text-white/80">
                <span className="inline-flex size-8 items-center justify-center rounded-xl bg-emerald-500">
                  <MessageCircle className="size-4 text-white" />
                </span>
                A WhatsApp receipt, every time
              </p>
              <p className="font-display text-display-lg md:text-display-xl relative mt-4 max-w-xl font-bold tracking-tight">
                Watch it travel from stall to doorstep
              </p>
              <p className="text-body-sm relative mt-3 max-w-2xl leading-relaxed text-white/70">
                Follow the order live on tracking, the same as if you had ordered for yourself. When
                your recipient confirms with their code, a receipt with who received it and when
                lands on your WhatsApp — along with a link to the full delivery trail.
              </p>
              <a
                href={orderHref}
                className="shadow-glow relative mt-7 inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-orange-500 px-9 text-base font-bold text-white transition hover:-translate-y-0.5 hover:bg-orange-600"
              >
                Start an order <ArrowRight className="size-5" />
              </a>
            </div>
          </Reveal>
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
