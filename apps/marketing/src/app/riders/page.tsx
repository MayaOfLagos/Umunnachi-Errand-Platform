import { Bike, ClipboardCheck, HandCoins, MapPin, Phone } from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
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
  const supportPhone = str(settings['support.phone']);
  const supportWhatsapp = str(settings['support.whatsapp']);
  const supportHours = str(settings['support.hours']);
  const supportEmail = str(settings['support.email']);

  const applyHref = whatsappHref(supportWhatsapp, RUNNER_APPLY_MESSAGE);
  const callHref = telHref(supportPhone);

  return (
    <div className="bg-cream text-ink min-h-screen">
      <SiteHeader orderHref={orderHref} />

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-5 pb-14 pt-12 text-center md:px-8 md:pb-20 md:pt-20">
        <p className="eyebrow text-ink-faint">For riders</p>
        <h1 className="font-display text-display-xl md:text-display-xl-lg mt-2 font-bold tracking-tight">
          Ride and earn
        </h1>
        <p className="mx-auto mt-3 inline-flex items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-600">
          <HandCoins className="size-4" />
          Keep the whole of every tip
        </p>
        <p className="text-body text-ink-muted mx-auto mt-4 max-w-2xl">
          Deliver food, groceries and packages around Umunnachi, on your own hours. Paid per
          delivery — and every kobo of every tip a customer leaves is yours, in full.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {applyHref && (
            <a
              href={applyHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-8 text-base font-semibold text-white transition hover:bg-emerald-600"
            >
              Apply on WhatsApp <Bike className="size-5" />
            </a>
          )}
          {callHref && (
            <a
              href={callHref}
              className="border-ink/5 text-ink hover:bg-cream-100 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border bg-white px-8 text-base font-semibold transition"
            >
              <Phone className="size-5" /> Call {formatPhone(supportPhone)}
            </a>
          )}
        </div>
      </section>

      {/* How pay works */}
      <section className="border-ink/5 border-t bg-white">
        <div className="mx-auto max-w-5xl px-5 py-14 md:px-8">
          <p className="eyebrow text-ink-faint">How pay works</p>
          <h2 className="font-display text-display-lg mt-1 font-bold tracking-tight">
            Every trip pays. Tips pay in full.
          </h2>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="bg-cream-100 rounded-2xl p-6">
              <p className="font-display text-display-sm font-bold">Per delivery</p>
              <p className="text-body-sm text-ink-muted mt-1">
                Each trip pays a delivery fee set by the platform’s live pricing — distance, night
                and market-day rates included. The fee is shown to you before you accept, so you
                never ride blind.
              </p>
            </div>
            <div className="bg-cream-100 rounded-2xl p-6">
              <p className="font-display text-display-sm font-bold">Tips, in full</p>
              <p className="text-body-sm text-ink-muted mt-1">
                Tips are never a lever the platform can touch: all of every tip reaches you, always.
                Withdrawals to your bank usually land the same working day.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* What signing up needs — the real runner checklist, in plain words */}
      <section className="mx-auto max-w-5xl px-5 py-14 md:px-8">
        <p className="eyebrow text-ink-faint">Signing up</p>
        <h2 className="font-display text-display-lg mt-1 font-bold tracking-tight">
          What you need to ride
        </h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {SIGNUP_STEPS.map((step, i) => (
            <div key={step.title} className="border-ink/5 rounded-2xl border bg-white p-6">
              <span className="inline-flex size-11 items-center justify-center rounded-xl bg-emerald-50">
                <ClipboardCheck className="size-5 text-emerald-600" />
              </span>
              <p className="font-display text-display-sm mt-4 font-bold">
                {i + 1}. {step.title}
              </p>
              <p className="text-body-sm text-ink-muted mt-1">{step.body}</p>
            </div>
          ))}
        </div>
        <div className="border-ink/5 text-body-sm text-ink-muted mt-6 flex items-start gap-2 rounded-2xl border bg-white p-6">
          <MapPin className="text-ink-faint mt-0.5 size-4 shrink-0" />
          <p>
            You ride inside Umunnachi — the five villages and four markets on the home page. Orders
            beyond the service area never reach you.
          </p>
        </div>
        {applyHref && (
          <div className="mt-8 text-center">
            <a
              href={applyHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-8 text-base font-semibold text-white transition hover:bg-emerald-600"
            >
              Apply on WhatsApp <Bike className="size-5" />
            </a>
          </div>
        )}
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
