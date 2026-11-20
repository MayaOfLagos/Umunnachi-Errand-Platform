import { notFound } from 'next/navigation';
import { Check, Gift, MessageCircle, Share2 } from 'lucide-react';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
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
      <SiteHeader orderHref={orderHref} />

      {/* Hero */}
      <section className="mx-auto max-w-5xl px-5 pb-12 pt-12 text-center md:px-8 md:pb-16 md:pt-20">
        <p className="eyebrow text-ink-faint">Referrals</p>
        <h1 className="font-display text-display-xl md:text-display-xl-lg mt-2 font-bold tracking-tight">
          Invite a friend, both earn
        </h1>
        <p className="text-body text-ink-muted mx-auto mt-4 max-w-2xl md:text-lg">{pitch}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {shareHref && (
            <a
              href={shareHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-8 text-base font-semibold text-white transition hover:bg-emerald-600"
            >
              <MessageCircle className="size-5" /> Share on WhatsApp
            </a>
          )}
          <a
            href={orderHref}
            className="border-ink/5 text-ink hover:bg-cream-100 inline-flex min-h-[48px] items-center justify-center rounded-xl border bg-white px-8 text-base font-semibold transition"
          >
            Start an order
          </a>
        </div>
      </section>

      {/* The terms, as the settings answer them */}
      {amounts.length > 0 && (
        <section className="mx-auto max-w-5xl px-5 pb-14 md:px-8">
          <div className="grid gap-3 sm:grid-cols-3">
            {amounts.map((row) => (
              <div
                key={row.label}
                className="border-ink/5 rounded-2xl border bg-white p-6 text-center"
              >
                <p className="eyebrow text-ink-faint">{row.label}</p>
                <p className="font-display text-display-lg mt-2 font-bold tabular-nums">
                  {row.value}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* How it works */}
      <section className="mx-auto max-w-5xl px-5 pb-14 md:px-8">
        <p className="eyebrow text-ink-faint">How it works</p>
        <h2 className="font-display text-display-lg mt-1 font-bold tracking-tight">
          Three steps, credit on delivery
        </h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {STEPS.map((step) => (
            <div key={step.title} className="border-ink/5 rounded-2xl border bg-white p-6">
              <span className="inline-flex size-11 items-center justify-center rounded-xl bg-emerald-50">
                <step.icon className="size-5 text-emerald-500" />
              </span>
              <p className="font-display text-display-sm mt-4 font-bold">{step.title}</p>
              <p className="text-body-sm text-ink-muted mt-1">{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* WhatsApp share band */}
      {shareHref && (
        <section className="border-ink/5 border-t bg-white">
          <div className="mx-auto max-w-5xl px-5 py-14 md:px-8">
            <div className="bg-cream-100 rounded-2xl p-6 text-center md:p-8">
              <p className="font-display text-display-md font-bold">
                Word of mouth is how Umunnachi finds out
              </p>
              <p className="text-body-sm text-ink-muted mx-auto mt-2 max-w-xl">
                Tell a friend about Errand. When their first order is delivered, the rewards land in
                both wallets — no forms, no waiting.
              </p>
              <a
                href={shareHref}
                target="_blank"
                rel="noreferrer"
                className="mt-6 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-8 text-base font-semibold text-white transition hover:bg-emerald-600"
              >
                <MessageCircle className="size-5" /> Share on WhatsApp
              </a>
            </div>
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
