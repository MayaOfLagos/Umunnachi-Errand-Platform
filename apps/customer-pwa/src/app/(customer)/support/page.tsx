import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { ChevronDown, ChevronLeft, ChevronRight, Mail, MessageCircle, Phone } from 'lucide-react';
import { requireUser } from '@errand/api-client/server';
import { featureOn, getPublicSettings } from '@/lib/catalogue/queries';
import { getViewer } from '@/lib/viewer';
import { getOrders } from '@/lib/orders';
import { orderTitle, stageMeta } from '@/lib/order-display';
import { cancelledBy, disputeWindowHours } from '@/lib/order-care';
import { formatDate, formatNaira } from '@/lib/format';
import { orderIcon, orderTint } from '../orders/_lib/stage-visuals';
import { cn } from '@/lib/cn';

export const metadata: Metadata = { title: 'Support · Errand' };
export const dynamic = 'force-dynamic';

/**
 * The page the home rail has been pointing at since Phase 5 and which did not
 * exist — "Chat with support" was a 404.
 *
 * EVERYTHING ON IT IS OPS-CONTROLLED. The number, the WhatsApp line and the
 * hours are `support.phone`, `support.whatsapp` and `support.hours` from
 * `admin_settings_public`; a hard-coded phone number on a support page is a
 * number nobody can change when the SIM does. A setting that is missing hides
 * its own action rather than rendering a dead `tel:` link.
 *
 * ONE LOUD THING: WhatsApp. It is how Umunnachi talks — the referral card
 * already sends a code that way — and it is emerald there for the same reason
 * it is emerald here. Calling is the second row, quiet, because a call costs a
 * customer airtime and reaches one person at a time.
 *
 * The message is written for them: their name, and the order reference when
 * they arrived from an order (`/support?order=E13996`). Support's first two
 * questions are always "who is this" and "which order", and a customer typing
 * a reference from memory gets it wrong.
 *
 * The orders under it go to the order's own page with the dispute drawer open,
 * rather than trying to be a second dispute form. There is one dispute flow and
 * it lives on the order.
 */
export default async function SupportPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  await requireUser('/login?next=/support');
  const { order: orderRef } = await searchParams;

  const [settings, viewer, orders] = await Promise.all([
    getPublicSettings(),
    getViewer(),
    getOrders().catch(() => []),
  ]);

  const hours = str(settings['support.hours']);
  const platformOpen = str(settings['hours.platform_open']);
  const platformClose = str(settings['hours.platform_close']);
  const platformHours =
    platformOpen && platformClose ? `Platform hours: ${platformOpen} – ${platformClose}` : null;
  const phone = str(settings['support.phone']);
  const whatsapp = digits(str(settings['support.whatsapp']));
  // `support.email` holds a sample address until the owner's domain is bought
  // (owner answer F27a, 2026-09-19; `scripts/ops/set-domain.mjs` moves it).
  // Empty draws no email option at all — never a `mailto:` on nothing.
  const email = str(settings['support.email']);
  // `support.response_time_text` is the promise, in the admin's own words, and
  // it is allowed to be empty: ops who cannot answer in five minutes at 23:00
  // clear the key and the line goes rather than a number in code outliving it.
  const responseText = str(settings['support.response_time_text']);
  const windowHours = disputeWindowHours(settings);
  const diasporaOn = featureOn(settings, 'features.diaspora_mode');

  const name = viewer?.name ?? 'a customer';
  const ref = orderRef?.trim().slice(0, 20);
  const message = ref
    ? `Hello Errand. This is ${name}. I need help with order #${ref}.`
    : `Hello Errand. This is ${name}. I need some help.`;

  const recent = orders.slice(0, 5);

  // Back goes where they came from. Arriving from an order (`?order=E13996`)
  // it is that order; arriving from the profile's Help row it is the profile.
  // A single hard-coded parent would be wrong for whichever half is not it.
  const from = ref ? recent.find((o) => o.ref === ref) : undefined;
  const backHref = (from ? `/orders/${from.id}` : '/profile') as Route;

  return (
    <div className="mx-auto max-w-3xl px-5 pb-4 pt-4 md:px-8 md:pt-8">
      <div className="flex items-start gap-3">
        <Link
          href={backHref}
          aria-label={from ? `Back to order ${from.ref}` : 'Back to profile'}
          className="border-ink/5 text-ink mt-0.5 grid h-11 w-11 shrink-0 place-items-center rounded-full border bg-white transition active:scale-95 md:hidden"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={2.5} />
        </Link>
        <div className="min-w-0">
          {(hours || platformHours) && (
            <p className="eyebrow text-ink-muted">
              {[hours ? `Support: ${hours}` : null, platformHours].filter(Boolean).join(' · ')}
            </p>
          )}
          <h1 className="font-display text-display-xl text-ink md:text-display-xl-lg font-bold">
            We&apos;re here
          </h1>
        </div>
      </div>
      <p className="text-body text-ink-muted mt-2">
        A person in Umunnachi reads these, not a robot. Tell us what happened and we will sort it.
        {responseText ? ` ${responseText}` : ''}
      </p>

      {/* The two ways to reach us --------------------------------------- */}
      <div className="mt-5 space-y-3">
        {whatsapp ? (
          <a
            href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl2 shadow-pop flex min-h-16 w-full items-center gap-3.5 bg-emerald-600 px-5 py-3 text-white transition active:scale-[0.99]"
          >
            <MessageCircle className="h-6 w-6 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="font-display text-display-md block font-bold">
                Message us on WhatsApp
              </span>
              {/* The order line first — it is the useful one — and otherwise
                  whatever ops promise about how fast they answer. With the
                  promise cleared there is no second line rather than a cheerful
                  "usually answered fast" nobody set. */}
              {(ref || responseText) && (
                <span className="text-body-sm block text-white/85">
                  {ref ? `Your name and order #${ref} are already typed in` : responseText}
                </span>
              )}
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-white/70" strokeWidth={2.5} />
          </a>
        ) : (
          <div className="rounded-xl2 border-ink/5 border bg-white p-5">
            <p className="text-body-sm text-ink-muted">
              {phone || email
                ? 'No WhatsApp line is set up yet. Use the other ways below.'
                : 'Errand has not published a way to reach support yet. Ask at the stall you ordered from.'}
            </p>
          </div>
        )}

        {phone && (
          <a
            href={`tel:${phone}`}
            className="rounded-xl2 border-ink/5 flex min-h-16 w-full items-center gap-3.5 border bg-white px-5 py-3 transition active:scale-[0.99]"
          >
            <span className="bg-cream-100 text-ink-soft grid h-10 w-10 shrink-0 place-items-center rounded-full">
              <Phone className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-display text-display-md text-ink block font-bold">Call us</span>
              <span className="text-body-sm text-ink-muted block tabular-nums">{phone}</span>
            </span>
            <ChevronRight className="text-ink-faint h-4 w-4 shrink-0" strokeWidth={2.5} />
          </a>
        )}

        {email && (
          <a
            href={`mailto:${email}?subject=${encodeURIComponent(
              ref ? `Order #${ref}` : 'Help with Errand',
            )}&body=${encodeURIComponent(message)}`}
            className="rounded-xl2 border-ink/5 flex min-h-16 w-full items-center gap-3.5 border bg-white px-5 py-3 transition active:scale-[0.99]"
          >
            <span className="bg-cream-100 text-ink-soft grid h-10 w-10 shrink-0 place-items-center rounded-full">
              <Mail className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-display text-display-md text-ink block font-bold">
                Email us
              </span>
              <span className="text-body-sm text-ink-muted block truncate">{email}</span>
            </span>
            <ChevronRight className="text-ink-faint h-4 w-4 shrink-0" strokeWidth={2.5} />
          </a>
        )}
      </div>

      {/* The orders --------------------------------------------------- */}
      {recent.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display text-display-lg text-ink font-bold">
            A problem with an order?
          </h2>
          <p className="text-body-sm text-ink-muted mt-1">
            Open the one you mean and tell us there — it reaches us with the order attached.
          </p>
          <ul className="divide-ink/5 border-ink/5 mt-3 divide-y overflow-hidden rounded-2xl border bg-white">
            {recent.map((o) => {
              const Icon = orderIcon(o);
              const tint = orderTint(o);
              const ended = cancelledBy(o.status);
              return (
                <li key={o.id}>
                  <Link
                    href={`/orders/${o.id}?dispute=1` as Route}
                    className="hover:bg-cream-50 active:bg-cream-100 group flex items-center gap-3 px-3.5 py-3 transition"
                  >
                    <span
                      className={cn(
                        'grid h-11 w-11 shrink-0 place-items-center rounded-xl',
                        tint.tile,
                      )}
                    >
                      <Icon className={cn('h-5 w-5', tint.mark)} strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="font-display text-display-sm text-ink min-w-0 truncate font-semibold">
                          {orderTitle(o)}
                        </span>
                        <span className="text-body-sm text-ink shrink-0 font-semibold tabular-nums">
                          {formatNaira(o.total_kobo)}
                        </span>
                      </span>
                      {/* Wraps rather than truncates: at 360 the ellipsis
                          landed inside the date, and the reference plus the
                          date are exactly what somebody uses to tell two
                          orders from the same stall apart. */}
                      <span className="text-caption text-ink-faint mt-1 block tabular-nums">
                        #{o.ref} · {ended?.label ?? stageMeta(o.stage).label} ·{' '}
                        {formatDate(o.placed_at)}
                      </span>
                    </span>
                    <ChevronRight
                      className="text-ink-faint h-4 w-4 shrink-0 transition group-hover:translate-x-0.5"
                      strokeWidth={2.5}
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* The questions ------------------------------------------------- */}
      <section className="mt-8">
        <h2 className="font-display text-display-lg text-ink font-bold">Questions we get</h2>
        <div className="divide-ink/5 border-ink/5 mt-3 divide-y overflow-hidden rounded-2xl border bg-white">
          <Faq q="When do I get a refund, and how long does it take?">
            A refund goes into your Errand wallet, not back to your card — usually within a minute
            of the order being cancelled or a dispute being decided. It shows up in Wallet as its
            own line with the order&apos;s reference on it, and you can spend it on any order.
          </Faq>
          <Faq q="Can I cancel an order?">
            Yes, up until a rider has collected it. Open the order and tap “Cancel this order”; the
            drawer tells you exactly what comes back before you confirm, because it depends on how
            far along the stall had got. Once a rider is carrying it, cancelling is no longer fair
            to them — tell us instead.
          </Faq>
          <Faq q="Can I cancel an errand the rider has already shopped for?">
            No. Once your rider has bought the things and recorded what they spent, that money is
            already out of their own pocket, so the errand cannot be cancelled from the app. Message
            us and we will sort it out with you and the rider.
          </Faq>
          <Faq q="What happens when I raise a dispute?">
            The order moves to “Under review” and someone here reads what you sent, checks it
            against the order and the rider&apos;s record, and decides what is fair. No money moves
            until then — and if money is owed back, it goes to your wallet.{' '}
            {windowHours > 0
              ? `You have ${windowHours} hours after delivery to raise one.`
              : 'Disputes are not open from the app just now, so message us instead.'}
          </Faq>
          <Faq q="What is the Errand wallet for?">
            It holds refunds, top-ups and referral rewards, and it pays for orders. Money in your
            wallet is spend-only: you can spend it on any stall or custom errand on Errand.
          </Faq>
          {diasporaOn && (
            <Faq q="Can I send an errand home from abroad?">
              Yes. Diaspora mode prices the errand in GBP, USD or EUR, and the person here receives
              it exactly as any other delivery. Start it from Profile → Send an errand home, and
              message us if the payment does not go through from your country.
            </Faq>
          )}
        </div>
      </section>

      <p className="text-caption text-ink-faint pb-2 pt-6 text-center">Errand · Umunnachi</p>
    </div>
  );
}

/** A setting that is missing, null or blank is treated the same: not set. */
function str(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** `wa.me` wants digits, no `+`, no spaces. */
function digits(value: string | null): string | null {
  if (!value) return null;
  const only = value.replace(/\D/g, '');
  return only.length >= 8 ? only : null;
}

/**
 * One question. A `<details>` rather than a state hook: it opens without
 * JavaScript, it is findable by the browser's own in-page search even while
 * closed, and a support page that needs to hydrate before it can answer
 * anything is the wrong shape for a customer on a bad line.
 */
function Faq({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="text-body text-ink min-w-0 flex-1 font-semibold">{q}</span>
        <ChevronDown
          className="text-ink-faint h-4 w-4 shrink-0 transition group-open:rotate-180"
          strokeWidth={2.5}
          aria-hidden="true"
        />
      </summary>
      <p className="text-body-sm text-ink-muted px-4 pb-4">{children}</p>
    </details>
  );
}
