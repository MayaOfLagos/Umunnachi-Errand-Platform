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
      <SiteHeader orderHref={orderHref} />

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-5 pb-14 pt-12 text-center md:px-8 md:pb-20 md:pt-20">
        <p className="eyebrow text-ink-faint">For stalls and kitchens</p>
        <h1 className="font-display text-display-xl md:text-display-xl-lg mt-2 font-bold tracking-tight">
          Sell on Errand
        </h1>
        {terms.activation_fee_kobo !== null && (
          <p className="mx-auto mt-3 inline-flex items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-600">
            <Store className="size-4" />
            Listing costs {formatNaira(terms.activation_fee_kobo)}, once
          </p>
        )}
        <p className="text-body text-ink-muted mx-auto mt-4 max-w-2xl">
          Your food reaches the whole of Umunnachi without you leaving the market. Orders come to
          your phone, a rider collects, and the money lands in your wallet the same day.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {applyHref && (
            <a
              href={applyHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-8 text-base font-semibold text-white transition hover:bg-emerald-600"
            >
              Apply on WhatsApp <ArrowRight className="size-5" />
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

      {/* Commission — exactly what vendor_terms() answers, nothing more */}
      <section className="border-ink/5 border-t bg-white">
        <div className="mx-auto max-w-5xl px-5 py-14 md:px-8">
          <p className="eyebrow text-ink-faint">What it costs</p>
          <h2 className="font-display text-display-lg mt-1 font-bold tracking-tight">
            One share, told up front
          </h2>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="bg-cream-100 rounded-2xl p-6">
              <p className="text-ink-soft flex items-center gap-2 text-sm font-semibold">
                <Banknote className="size-4" /> Activation
              </p>
              <p className="font-display text-display-md mt-2 font-bold tabular-nums">
                {terms.activation_fee_kobo !== null ? formatNaira(terms.activation_fee_kobo) : '—'}
              </p>
              <p className="text-body-sm text-ink-muted mt-1">
                A one-time listing payment, stated here exactly as the platform answers it.
              </p>
            </div>
            <div className="bg-cream-100 rounded-2xl p-6">
              <p className="text-ink-soft flex items-center gap-2 text-sm font-semibold">
                <BadgePercent className="size-4" /> Commission
              </p>
              {terms.commission_visible && terms.standard_commission_pct !== null ? (
                <>
                  <p className="font-display text-display-md mt-2 font-bold tabular-nums">
                    {formatPct(terms.standard_commission_pct)}%
                  </p>
                  <p className="text-body-sm text-ink-muted mt-1">
                    The standard rate, taken on delivered orders only. Your own rate is confirmed
                    with you when you sign up.
                  </p>
                </>
              ) : (
                <p className="text-body text-ink-soft mt-2">
                  You pay a share on delivered orders only — nothing on cancelled or unsold items.
                  The exact rate is confirmed with you when you sign up.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* How signing up works — the real verification checklist, in plain words */}
      <section className="mx-auto max-w-5xl px-5 py-14 md:px-8">
        <p className="eyebrow text-ink-faint">Signing up</p>
        <h2 className="font-display text-display-lg mt-1 font-bold tracking-tight">
          Three steps to your first order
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
      </section>

      {/* Payouts + what sells */}
      <section className="border-ink/5 border-t bg-white">
        <div className="mx-auto max-w-5xl px-5 py-14 md:px-8">
          <p className="eyebrow text-ink-faint">Money and range</p>
          <h2 className="font-display text-display-lg mt-1 font-bold tracking-tight">
            Paid the same day you sell
          </h2>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="bg-cream-100 rounded-2xl p-6">
              <p className="text-ink-soft flex items-center gap-2 text-sm font-semibold">
                <Wallet className="size-4" /> Wallet payouts
              </p>
              <p className="text-body-sm text-ink-muted mt-2">
                What a delivered order earned you lands in your Errand wallet the moment the runner
                confirms the delivery, minus commission. Moving it to your bank usually lands the
                same working day
                {minPayoutKobo !== null && minPayoutKobo > 0 && (
                  <>, from {formatNaira(minPayoutKobo)}</>
                )}
                .
              </p>
            </div>
            <div className="bg-cream-100 rounded-2xl p-6">
              <p className="text-ink-soft flex items-center gap-2 text-sm font-semibold">
                <MapPin className="size-4" /> What sells here
              </p>
              <p className="text-body-sm text-ink-muted mt-2">{categories.join(' · ')}</p>
              <p className="text-body-sm text-ink-muted mt-2">
                From the villages and markets we already run in — see the home page for the full
                list.
              </p>
              <Link
                href="/"
                className="mt-2 inline-block text-sm font-semibold text-emerald-600 hover:underline"
              >
                Back to home
              </Link>
            </div>
          </div>
          {applyHref && (
            <div className="mt-8 text-center">
              <a
                href={applyHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-8 text-base font-semibold text-white transition hover:bg-emerald-600"
              >
                Apply on WhatsApp <ArrowRight className="size-5" />
              </a>
            </div>
          )}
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
