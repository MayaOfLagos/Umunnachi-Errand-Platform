import { ArrowRight, Bike, ClipboardCheck, HandCoins, MapPin, Phone } from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { Reveal } from '@/components/reveal';
import { formatPhone, telHref, whatsappHref, RUNNER_APPLY_MESSAGE } from '@/lib/apply-links';
import { getPublicSettings, str } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Ride and earn — Umunnachi',
  description:
    'Deliver food, groceries and packages around Umunnachi. Paid per delivery, every kobo of every tip yours.',
};

/**
 * The rider pitch. No tunable number lives on this page: tips are a
 * platform invariant (100% of every tip reaches the rider, money
 * contract §4.4), pay is per delivery from the live pricing settings the
 * product already uses, and the checklist below is the runner KYC the
 * platform actually verifies. Loud thing: WhatsApp apply.
 */

const SIGNUP_STEPS = [
  {
    title: 'Prove who you are',
    body: 'Your ID — NIN slip or voter card — and a guarantor in Umunnachi who will vouch for you.',
  },
  {
    title: 'Show you can ride',
    body: 'A valid rider’s licence, a photo of your bike and your plate number.',
  },
  {
    title: 'Get paid',
    body: 'Your home address, a bank account you verify yourself, and the runner terms accepted.',
  },
];

export default async function RidersPage() {
  const settings = await getPublicSettings();

  const orderHref = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/+$/, '') || '/';
  const loginHref = orderHref === '/' ? '/login' : `${orderHref}/login`;
  const supportPhone = str(settings['support.phone']);
  const supportWhatsapp = str(settings['support.whatsapp']);
  const supportHours = str(settings['support.hours']);
  const supportEmail = str(settings['support.email']);

  const applyHref = whatsappHref(supportWhatsapp, RUNNER_APPLY_MESSAGE);
  const callHref = telHref(supportPhone);

  return (
    <div className="bg-cream text-ink min-h-screen">
      <SiteHeader orderHref={orderHref} loginHref={loginHref} />

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-5 pb-12 pt-12 text-center md:px-8 md:pb-14 md:pt-16">
        <Reveal>
          <p className="inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-50 px-4 py-1.5 text-xs font-bold text-emerald-600">
            <Bike className="size-4" aria-hidden />
            For riders
          </p>
          <h1 className="font-display text-display-2xl md:text-display-2xl-lg mx-auto mt-4 max-w-3xl font-bold tracking-tight">
            Ride and{' '}
            <span className="relative inline-block text-emerald-600">
              earn
              <svg
                aria-hidden
                viewBox="0 0 220 12"
                preserveAspectRatio="none"
                className="absolute -bottom-1 left-0 h-2.5 w-full text-emerald-500"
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
          <p className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-600">
            <HandCoins className="size-4" aria-hidden />
            Keep the whole of every tip
          </p>
          <p className="text-body text-ink-muted md:text-body-lg mx-auto mt-4 max-w-2xl">
            Deliver food, groceries and packages around Umunnachi, on your own hours. Paid per
            delivery — and every kobo of every tip a customer leaves is yours, in full.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {applyHref && (
              <a
                href={applyHref}
                target="_blank"
                rel="noreferrer"
                className="hover:shadow-float inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-emerald-500 px-9 text-base font-bold text-white transition hover:-translate-y-0.5 hover:bg-emerald-600"
              >
                Apply on WhatsApp <Bike className="size-5" aria-hidden />
              </a>
            )}
            {callHref && (
              <a
                href={callHref}
                className="border-ink/10 text-ink hover:border-ink/20 hover:shadow-soft inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full border bg-white px-9 text-base font-bold transition hover:-translate-y-0.5"
              >
                <Phone className="size-5" aria-hidden /> Call {formatPhone(supportPhone)}
              </a>
            )}
          </div>
        </Reveal>
      </section>

      {/* How pay works */}
      <section className="border-ink/5 border-t bg-white">
        <div className="mx-auto max-w-5xl px-5 py-14 md:px-8 md:py-16">
          <Reveal>
            <p className="eyebrow-dot text-emerald-600">How pay works</p>
            <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
              Every trip pays. Tips pay in full.
            </h2>
          </Reveal>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 md:gap-4">
            <Reveal delay={0}>
              <div className="border-ink/5 shadow-card h-full rounded-3xl border bg-gradient-to-b from-emerald-50 to-white p-6 md:p-8">
                <p className="font-display text-display-sm font-bold">Per delivery</p>
                <p className="text-body-sm text-ink-muted mt-2 leading-relaxed">
                  Each trip pays a delivery fee set by the platform’s live pricing — distance, night
                  and market-day rates included. The fee is shown to you before you accept, so you
                  never ride blind.
                </p>
              </div>
            </Reveal>
            <Reveal delay={120}>
              <div className="border-ink/5 shadow-card h-full rounded-3xl border bg-white p-6 md:p-8">
                <p className="font-display text-display-sm font-bold">Tips, in full</p>
                <p className="text-body-sm text-ink-muted mt-2 leading-relaxed">
                  Tips are never a lever the platform can touch: all of every tip reaches you,
                  always. Withdrawals to your bank usually land the same working day.
                </p>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* What signing up needs — the real runner checklist, in plain words */}
      <section className="mx-auto max-w-5xl px-5 py-14 md:px-8 md:py-16">
        <Reveal>
          <p className="eyebrow-dot text-emerald-600">Signing up</p>
          <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
            What you need to ride
          </h2>
        </Reveal>
        <div className="relative mt-8 grid gap-3 sm:grid-cols-3 md:gap-4">
          <div
            aria-hidden
            className="absolute left-0 right-0 top-12 hidden border-t-2 border-dashed border-emerald-500/25 sm:block"
          />
          {SIGNUP_STEPS.map((step, i) => (
            <Reveal key={step.title} delay={i * 120} className="relative">
              <div className="border-ink/5 shadow-card hover:shadow-float relative h-full overflow-hidden rounded-3xl border bg-white p-6 transition duration-300 hover:-translate-y-1.5">
                <span
                  aria-hidden
                  className="font-display text-cream-200 pointer-events-none absolute -right-1 -top-3 text-[72px] font-bold leading-none"
                >
                  {i + 1}
                </span>
                <span className="shadow-soft relative inline-flex size-12 items-center justify-center rounded-2xl bg-emerald-500 text-white">
                  <ClipboardCheck className="size-5" aria-hidden />
                </span>
                <p className="font-display text-display-sm relative mt-5 font-bold">{step.title}</p>
                <p className="text-body-sm text-ink-muted relative mt-2 leading-relaxed">
                  {step.body}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
        <Reveal delay={100}>
          <div className="border-ink/5 text-body-sm text-ink-muted shadow-card mt-6 flex items-start gap-3 rounded-3xl border bg-white p-6">
            <MapPin className="text-ink-faint mt-0.5 size-4 shrink-0" aria-hidden />
            <p>
              You ride inside Umunnachi — the five villages and four markets on the home page.
              Orders beyond the service area never reach you.
            </p>
          </div>
        </Reveal>
      </section>

      {/* Closing CTA */}
      {applyHref && (
        <section className="border-ink/5 border-t bg-white">
          <div className="mx-auto max-w-5xl px-5 py-14 md:px-8 md:py-16">
            <Reveal>
              <div className="grain bg-ink relative overflow-hidden rounded-[28px] p-6 text-center text-white md:p-10">
                <div
                  aria-hidden
                  className="pointer-events-none absolute -left-16 -top-16 size-56 rounded-full bg-emerald-500/25 blur-3xl"
                />
                <div
                  aria-hidden
                  className="pointer-events-none absolute -bottom-16 -right-16 size-56 rounded-full bg-orange-500/25 blur-3xl"
                />
                <p className="font-display text-display-lg md:text-display-xl relative mx-auto max-w-xl font-bold tracking-tight">
                  Ready when you are
                </p>
                <p className="text-body-sm relative mx-auto mt-3 max-w-xl leading-relaxed text-white/70">
                  Send one WhatsApp message and ops takes it from there — what you need, what
                  happens next, when you ride first.
                </p>
                <a
                  href={applyHref}
                  target="_blank"
                  rel="noreferrer"
                  className="relative mt-7 inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-emerald-500 px-9 text-base font-bold text-white transition hover:-translate-y-0.5 hover:bg-emerald-600"
                >
                  Apply on WhatsApp <ArrowRight className="size-5" aria-hidden />
                </a>
              </div>
            </Reveal>
          </div>
        </section>
      )}

      <SiteFooter
        phone={supportPhone}
        whatsapp={supportWhatsapp}
        hours={supportHours}
        email={supportEmail}
      />
    </div>
  );
}
