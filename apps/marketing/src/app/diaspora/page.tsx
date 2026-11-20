import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, Bike, CreditCard, MessageCircle, ShieldCheck } from 'lucide-react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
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

  return (
    <div className="bg-cream text-ink min-h-screen">
      <SiteHeader orderHref={orderHref} />

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-5 pb-12 pt-12 text-center md:px-8 md:pb-16 md:pt-20">
        <p className="eyebrow text-ink-faint">Diaspora mode</p>
        <h1 className="font-display text-display-xl md:text-display-xl-lg mt-2 font-bold tracking-tight">
          Send home from anywhere
        </h1>
        <p className="text-body text-ink-muted mx-auto mt-4 max-w-2xl md:text-lg">
          Order food, groceries and packages for family in Umunnachi, pay from abroad, and know the
          moment it lands.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a
            href={orderHref}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-orange-500 px-8 text-base font-semibold text-white transition hover:bg-orange-600"
          >
            Start an order <ArrowRight className="size-5" />
          </a>
          <Link
            href="#how-it-works"
            className="border-ink/5 text-ink hover:bg-cream-100 inline-flex min-h-[48px] items-center justify-center rounded-xl border bg-white px-8 text-base font-semibold transition"
          >
            See how it works
          </Link>
        </div>
      </section>

      {/* The split: you pay, they receive. The one place the diaspora
          gradient is allowed — payer/recipient, nowhere else. */}
      <section className="mx-auto max-w-5xl px-5 pb-14 md:px-8">
        <div className="rounded-xl2 from-diaspora-from via-diaspora-via to-diaspora-to bg-gradient-to-r p-6 text-white md:p-10">
          <h2 className="font-display text-display-lg font-bold tracking-tight">
            You pay. They receive.
          </h2>
          <p className="text-body-sm mt-2 max-w-xl text-white/85">
            One order, two sides of the world. The money never leaves your hands until the food is
            in theirs.
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="text-ink rounded-2xl bg-white p-6">
              <p className="text-caption text-diaspora-via inline-flex rounded-full bg-purple-50 px-3 py-1 font-bold tracking-wide">
                YOU PAY
              </p>
              <p className="font-display text-display-sm mt-3 font-bold">From wherever you are</p>
              <p className="text-body-sm text-ink-muted mt-1">
                You place the order and pay for it at checkout. Your family pays nothing — not for
                the food, not for the delivery.
              </p>
            </div>
            <div className="text-ink rounded-2xl bg-white p-6">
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
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mx-auto max-w-5xl scroll-mt-20 px-5 pb-14 md:px-8">
        <p className="eyebrow text-ink-faint">How it works</p>
        <h2 className="font-display text-display-lg mt-1 font-bold tracking-tight">
          Three steps across the distance
        </h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {STEPS.map((step) => (
            <div key={step.title} className="border-ink/5 rounded-2xl border bg-white p-6">
              <span className="inline-flex size-11 items-center justify-center rounded-xl bg-orange-50">
                <step.icon className="size-5 text-orange-600" />
              </span>
              <p className="font-display text-display-sm mt-4 font-bold">{step.title}</p>
              <p className="text-body-sm text-ink-muted mt-1">{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Receipt + tracking */}
      <section className="border-ink/5 border-t bg-white">
        <div className="mx-auto max-w-5xl px-5 py-14 md:px-8">
          <div className="bg-cream-100 rounded-2xl p-6 md:p-8">
            <p className="text-ink-soft flex items-center gap-2 text-sm font-semibold">
              <MessageCircle className="size-4" /> A WhatsApp receipt, every time
            </p>
            <p className="font-display text-display-md mt-2 font-bold">
              Watch it travel from stall to doorstep
            </p>
            <p className="text-body-sm text-ink-muted mt-2 max-w-2xl">
              Follow the order live on tracking, the same as if you had ordered for yourself. When
              your recipient confirms with their code, a receipt with who received it and when lands
              on your WhatsApp — along with a link to the full delivery trail.
            </p>
          </div>
          <div className="mt-8 text-center">
            <a
              href={orderHref}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-orange-500 px-8 text-base font-semibold text-white transition hover:bg-orange-600"
            >
              Start an order <ArrowRight className="size-5" />
            </a>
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
