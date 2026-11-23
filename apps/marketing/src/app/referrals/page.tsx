import { notFound } from 'next/navigation';
import { ArrowRight, Check, Gift, MessageCircle, Share2 } from 'lucide-react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { Reveal } from '@/components/reveal';
import { whatsappHref } from '@/lib/apply-links';
import { formatNaira, getPublicSettings, num, str } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Referrals — Invite, both earn | Errand',
  description: 'Invite a friend to Errand. When their first order lands, you both get credited.',
};

/**
 * The invite-a-friend programme in public words. Rewards and the qualifying
 * first order come from `referral.*` settings at render time — a missing
 * amount is not mentioned, and with no amounts at all the page promises
 * nothing. WhatsApp carries the share because that is where a code travels
 * in Umunnachi (the shape the (16) mockup proved).
 *
 * Gated on `referral.enabled` being explicitly true — the same rule the
 * customer app's server applies before it accepts a code — so the page can
 * never advertise a programme the server would refuse. Anything else draws
 * the section absent (a 404), never an apology page.
 */

export default async function ReferralsPage() {
  const settings = await getPublicSettings();

  if (settings['referral.enabled'] !== true) notFound();

  const rewardReferrer = num(settings['referral.reward_referrer_kobo']);
  const rewardInvitee = num(settings['referral.reward_invitee_kobo']);
  const minOrder = num(settings['referral.min_order_kobo']);

  const supportPhone = str(settings['support.phone']);
  const supportWhatsapp = str(settings['support.whatsapp']);
  const supportHours = str(settings['support.hours']);
  const supportEmail = str(settings['support.email']);

  const orderHref = (process.env.NEXT_PUBLIC_APP_URL ?? '').replace(/\/+$/, '') || '/';
  const loginHref = orderHref === '/' ? '/login' : `${orderHref}/login`;

  const mine = rewardReferrer ?? 0;
  const theirs = rewardInvitee ?? 0;
  const min = minOrder ?? 0;
  const qualifier = min > 0 ? ` of ${formatNaira(min)} or more` : '';

  const pitch =
    mine > 0 && theirs > 0
      ? `You get ${formatNaira(mine)} when a friend completes their first order${qualifier}, and they get ${formatNaira(theirs)}.`
      : mine > 0
        ? `You get ${formatNaira(mine)} when a friend completes their first order${qualifier}.`
        : theirs > 0
          ? `Your friend gets ${formatNaira(theirs)} on their first order${qualifier}.`
          : 'Share it with a friend so they can order in Umunnachi too.';

  const shareMessage = `Order food, groceries and errands in Umunnachi on Errand. Sign up and place your first order, and we both earn.`;
  const shareHref = whatsappHref(supportWhatsapp, shareMessage);

  const STEPS = [
    {
      icon: Share2,
      title: 'Share the word',
      body: 'Send a friend to Errand — on WhatsApp, in person, however you reach them.',
    },
    {
      icon: Check,
      title: 'They place their first order',
      body: `They sign up and complete their first order${qualifier}.`,
    },
    {
      icon: Gift,
      title: 'You both get credited',
      body:
        mine > 0 && theirs > 0
          ? `${formatNaira(mine)} lands in your wallet and ${formatNaira(theirs)} in theirs.`
          : mine > 0
            ? `${formatNaira(mine)} lands in your wallet.`
            : theirs > 0
              ? `${formatNaira(theirs)} lands in their wallet.`
              : 'Credit lands in your wallets once their first order is delivered.',
    },
  ];

  const amounts = [
    { label: 'You get', value: mine > 0 ? formatNaira(mine) : null },
    { label: 'They get', value: theirs > 0 ? formatNaira(theirs) : null },
    { label: 'Their first order', value: min > 0 ? `${formatNaira(min)} or more` : null },
  ].filter((row) => row.value !== null);

  return (
    <div className="bg-cream text-ink min-h-screen">
      <SiteHeader orderHref={orderHref} loginHref={loginHref} />

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-5 pb-12 pt-12 text-center md:px-8 md:pb-14 md:pt-16">
        <Reveal>
          <p className="inline-flex items-center gap-2 rounded-full border border-orange-500/20 bg-orange-50 px-4 py-1.5 text-xs font-bold text-orange-600">
            <Gift className="size-4" aria-hidden />
            Referrals
          </p>
          <h1 className="font-display text-display-2xl md:text-display-2xl-lg mx-auto mt-4 max-w-3xl font-bold tracking-tight">
            Invite a friend,{' '}
            <span className="relative inline-block text-orange-600">
              both earn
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
          <p className="text-body text-ink-muted md:text-body-lg mx-auto mt-5 max-w-2xl">{pitch}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {shareHref && (
              <a
                href={shareHref}
                target="_blank"
                rel="noreferrer"
                className="hover:shadow-float inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-emerald-500 px-9 text-base font-bold text-white transition hover:-translate-y-0.5 hover:bg-emerald-600"
              >
                <MessageCircle className="size-5" /> Share on WhatsApp
              </a>
            )}
            <a
              href={orderHref}
              className="border-ink/10 text-ink hover:border-ink/20 hover:shadow-soft inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full border bg-white px-9 text-base font-bold transition hover:-translate-y-0.5"
            >
              Start an order <ArrowRight className="size-5" />
            </a>
          </div>
        </Reveal>
      </section>

      {/* The terms, as the settings answer them */}
      {amounts.length > 0 && (
        <section className="mx-auto max-w-5xl px-5 pb-14 md:px-8">
          <Reveal>
            <div className="grid gap-3 sm:grid-cols-3 md:gap-4">
              {amounts.map((row, i) => (
                <div
                  key={row.label}
                  className={`shadow-card rounded-3xl border p-6 text-center md:p-8 ${
                    i === 0
                      ? 'border-orange-500/20 bg-gradient-to-b from-orange-50 to-white'
                      : 'border-ink/5 bg-white'
                  }`}
                >
                  <p className="eyebrow text-ink-faint">{row.label}</p>
                  <p
                    className={`font-display text-display-xl md:text-display-2xl mt-2 font-bold tabular-nums ${
                      i === 0 ? 'text-orange-600' : 'text-ink'
                    }`}
                  >
                    {row.value}
                  </p>
                </div>
              ))}
            </div>
          </Reveal>
        </section>
      )}

      {/* How it works */}
      <section className="mx-auto max-w-5xl px-5 pb-14 md:px-8">
        <Reveal>
          <p className="eyebrow-dot text-orange-600">How it works</p>
          <h2 className="font-display text-display-lg md:text-display-xl mt-2 font-bold tracking-tight">
            Three steps, credit on delivery
          </h2>
        </Reveal>
        <div className="relative mt-8 grid gap-3 sm:grid-cols-3 md:gap-4">
          <div
            aria-hidden
            className="absolute left-0 right-0 top-12 hidden border-t-2 border-dashed border-emerald-500/25 sm:block"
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
                <span className="shadow-soft relative inline-flex size-12 items-center justify-center rounded-2xl bg-emerald-500 text-white">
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

      {/* WhatsApp share band */}
      {shareHref && (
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
                  Word of mouth is how Umunnachi finds out
                </p>
                <p className="text-body-sm relative mx-auto mt-3 max-w-xl leading-relaxed text-white/70">
                  Tell a friend about Errand. When their first order is delivered, the rewards land
                  in both wallets — no forms, no waiting.
                </p>
                <a
                  href={shareHref}
                  target="_blank"
                  rel="noreferrer"
                  className="relative mt-7 inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-emerald-500 px-9 text-base font-bold text-white transition hover:-translate-y-0.5 hover:bg-emerald-600"
                >
                  <MessageCircle className="size-5" /> Share on WhatsApp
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
