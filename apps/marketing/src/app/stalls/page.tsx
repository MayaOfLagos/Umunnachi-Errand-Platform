import Link from 'next/link';
import {
  ArrowRight,
  BadgePercent,
  Banknote,
  ClipboardCheck,
  MapPin,
  Phone,
  Store,
  Wallet,
} from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { Reveal } from '@/components/reveal';
import { formatPhone, telHref, whatsappHref, VENDOR_APPLY_MESSAGE } from '@/lib/apply-links';
import { featureOn, formatNaira, getPublicSettings, num, str } from '@/lib/settings';
import { createServerClient } from '@errand/api-client/server';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Sell on Errand — Umunnachi',
  description:
    'List your stall or kitchen on Errand. No activation fee, same-day wallet payouts, and a commission you are told up front.',
};

/**
 * The stall pitch. Numbers come from the live settings: the activation fee
 * and the commission visibility answer of vendor_terms(), the minimum
 * withdrawal from payouts.min_amount_kobo, the category flags from
 * features.*_category. Commission copy has exactly two states — the RPC's
 * standard rate when it is visible, the delivered-orders-only sentence when
 * it is not — and never a hard-coded percent. Loud thing: WhatsApp apply.
 */

type Terms = {
  activation_fee_kobo: number | null;
  commission_visible: boolean;
  standard_commission_pct: number | null;
};

async function getVendorTerms(): Promise<Terms> {
  const sb = await createServerClient();
  const { data, error } = await sb.rpc('vendor_terms');
  if (error || !data || typeof data !== 'object') {
    return { activation_fee_kobo: null, commission_visible: false, standard_commission_pct: null };
  }
  const t = data as Record<string, unknown>;
  return {
    activation_fee_kobo: num(t.activation_fee_kobo),
    commission_visible: t.commission_visible === true,
    standard_commission_pct: num(t.standard_commission_pct),
  };
}

/** A numeric percent straight from the setting, never a figure typed here. */
function formatPct(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

const SIGNUP_STEPS = [
  {
    title: 'Tell us your stall',
    body: 'Business name, shop address and the market you trade in.',
  },
  {
    title: 'Show us the shop',
    body: 'Your ID and a photo of the front of your stall or kitchen, taken today.',
  },
  {
    title: 'Get paid',
    body: 'Verify a bank account in your name and accept the vendor terms. Registered businesses can also add a CAC number.',
  },
];

export default async function StallsPage() {
  const [settings, terms] = await Promise.all([getPublicSettings(), getVendorTerms()]);

  const orderHref = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/+$/, '') || '/';
  const loginHref = orderHref === '/' ? '/login' : `${orderHref}/login`;
  const supportPhone = str(settings['support.phone']);
  const supportWhatsapp = str(settings['support.whatsapp']);
  const supportHours = str(settings['support.hours']);
  const supportEmail = str(settings['support.email']);
  const minPayoutKobo = num(settings['payouts.min_amount_kobo']);

  const applyHref = whatsappHref(supportWhatsapp, VENDOR_APPLY_MESSAGE);
  const callHref = telHref(supportPhone);

  const categories = ['Food', 'Groceries'];
  if (featureOn(settings, 'features.pharmacy_category')) categories.push('Pharmacy');

  return (
    <div className="bg-cream text-ink min-h-screen">
      <SiteHeader orderHref={orderHref} loginHref={loginHref} />

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-5 pb-12 pt-12 text-center md:px-8 md:pb-14 md:pt-16">
        <Reveal>
          <p className="inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-50 px-4 py-1.5 text-xs font-bold text-emerald-600">
            <Store className="size-4" aria-hidden />
            For stalls and kitchens
          </p>
          <h1 className="font-display text-display-2xl md:text-display-2xl-lg mx-auto mt-4 max-w-3xl font-bold tracking-tight">
            Sell on{' '}
            <span className="relative inline-block text-emerald-600">
              Errand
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
          {terms.activation_fee_kobo !== null && (
            <p className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-600">
              <Store className="size-4" aria-hidden />
              Listing costs {formatNaira(terms.activation_fee_kobo)}, once
            </p>
          )}
          <p className="text-body text-ink-muted md:text-body-lg mx-auto mt-4 max-w-2xl">
            Your food reaches the whole of Umunnachi without you leaving the market. Orders come to
            your phone, a rider collects, and the money lands in your wallet the same day.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {applyHref && (
              <a
                href={applyHref}
                target="_blank"
                rel="noreferrer"
                className="hover:shadow-float inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-emerald-500 px-9 text-base font-bold text-white transition hover:-translate-y-0.5 hover:bg-emerald-600"
              >
                Apply on WhatsApp <ArrowRight className="size-5" aria-hidden />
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

      {/* Commission — exactly what vendor_terms() answers, nothing more */}
      <section className="border-ink/5 border-t bg-white">
        <div className="mx-auto max-w-5xl px-5 py-14 md:px-8 md:py-16">
          <Reveal>
            <p className="eyebrow-dot text-emerald-600">What it costs</p>
            <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
              One share, told up front
            </h2>
          </Reveal>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 md:gap-4">
            <Reveal delay={0}>
              <div className="border-ink/5 shadow-card h-full rounded-3xl border bg-gradient-to-b from-emerald-50 to-white p-6 md:p-8">
                <p className="text-ink-soft flex items-center gap-2 text-sm font-bold">
                  <Banknote className="size-4" aria-hidden /> Activation
                </p>
                <p className="font-display text-display-lg mt-3 font-bold tabular-nums">
                  {terms.activation_fee_kobo !== null
                    ? formatNaira(terms.activation_fee_kobo)
                    : '—'}
                </p>
                <p className="text-body-sm text-ink-muted mt-2 leading-relaxed">
                  A one-time listing payment, stated here exactly as the platform answers it.
                </p>
              </div>
            </Reveal>
            <Reveal delay={120}>
              <div className="border-ink/5 shadow-card h-full rounded-3xl border bg-white p-6 md:p-8">
                <p className="text-ink-soft flex items-center gap-2 text-sm font-bold">
                  <BadgePercent className="size-4" aria-hidden /> Commission
                </p>
                {terms.commission_visible && terms.standard_commission_pct !== null ? (
                  <>
                    <p className="font-display text-display-lg mt-3 font-bold tabular-nums">
                      {formatPct(terms.standard_commission_pct)}%
                    </p>
                    <p className="text-body-sm text-ink-muted mt-2 leading-relaxed">
                      The standard rate, taken on delivered orders only. Your own rate is confirmed
                      with you when you sign up.
                    </p>
                  </>
                ) : (
                  <p className="text-body text-ink-soft mt-3 leading-relaxed">
                    You pay a share on delivered orders only — nothing on cancelled or unsold items.
                    The exact rate is confirmed with you when you sign up.
                  </p>
                )}
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* How signing up works — the real verification checklist, in plain words */}
      <section className="mx-auto max-w-5xl px-5 py-14 md:px-8 md:py-16">
        <Reveal>
          <p className="eyebrow-dot text-emerald-600">Signing up</p>
          <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
            Three steps to your first order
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
      </section>

      {/* Payouts + what sells */}
      <section className="border-ink/5 border-t bg-white">
        <div className="mx-auto max-w-5xl px-5 py-14 md:px-8 md:py-16">
          <Reveal>
            <p className="eyebrow-dot text-emerald-600">Money and range</p>
            <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
              Paid the same day you sell
            </h2>
          </Reveal>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 md:gap-4">
            <Reveal delay={0}>
              <div className="border-ink/5 bg-cream shadow-card h-full rounded-3xl border p-6 md:p-8">
                <p className="text-ink-soft flex items-center gap-2 text-sm font-bold">
                  <Wallet className="size-4" aria-hidden /> Wallet payouts
                </p>
                <p className="text-body-sm text-ink-muted mt-3 leading-relaxed">
                  What a delivered order earned you lands in your Errand wallet the moment the
                  runner confirms the delivery, minus commission. Moving it to your bank usually
                  lands the same working day
                  {minPayoutKobo !== null && minPayoutKobo > 0 && (
                    <>, from {formatNaira(minPayoutKobo)}</>
                  )}
                  .
                </p>
              </div>
            </Reveal>
            <Reveal delay={120}>
              <div className="border-ink/5 bg-cream shadow-card h-full rounded-3xl border p-6 md:p-8">
                <p className="text-ink-soft flex items-center gap-2 text-sm font-bold">
                  <MapPin className="size-4" aria-hidden /> What sells here
                </p>
                <p className="text-body-sm text-ink-soft mt-3 font-semibold">
                  {categories.join(' · ')}
                </p>
                <p className="text-body-sm text-ink-muted mt-2 leading-relaxed">
                  From the villages and markets we already run in — see the home page for the full
                  list.
                </p>
                <Link
                  href="/"
                  className="mt-3 inline-block text-sm font-bold text-emerald-600 hover:underline"
                >
                  Back to home
                </Link>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      {applyHref && (
        <section className="mx-auto max-w-5xl px-5 pb-14 md:px-8 md:pb-16">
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
                Your stall, across all of Umunnachi
              </p>
              <p className="text-body-sm relative mx-auto mt-3 max-w-xl leading-relaxed text-white/70">
                One WhatsApp message starts it — tell us your stall, show us the shop, and your food
                reaches the whole town.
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
