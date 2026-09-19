import type { Metadata } from 'next';
import Link from 'next/link';
import type { Route } from 'next';
import { ClockIcon, MailIcon, MessageCircleIcon, PhoneIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ahia/display';
import { Card, CardMeta, CardTitle, Well } from '@/components/ahia/surface';
import { formatPhone } from '@/lib/format';
import { getSupportContact, telHref, whatsappHref } from '@/lib/settings';
import { getVendorContext } from '@/lib/vendor';
import { SUPPORT_TOPICS } from './_lib/topics';

export const metadata: Metadata = { title: 'Support' };

/**
 * The one page a stall owner reaches for when something has gone wrong.
 *
 * Two ways to reach a person, then the five questions the support line actually
 * receives — each one answered here and pointed at the screen that settles it,
 * because a vendor who can finish the job themselves at 21:00 does not need us
 * to pick up. Contact details come from the public `support.*` settings ops
 * control, never from a constant in this file: a number that has changed and a
 * page that still shows the old one is worse than no page.
 */
export default async function SupportPage() {
  const [support, ctx] = await Promise.all([getSupportContact(), getVendorContext()]);
  const stall = ctx?.vendor?.displayName ?? null;
  const wa = whatsappHref(
    support.whatsapp,
    stall ? `Hello Errand, this is ${stall}. ` : 'Hello Errand, ',
  );
  const tel = telHref(support.phone);
  // `support.email` holds a sample until the owner's domain is bought (owner
  // answer F27a), and an empty setting draws no button (admin-control P8/W2).
  const mail = support.email
    ? `mailto:${support.email}?subject=${encodeURIComponent(
        stall ? `Errand stall: ${stall}` : 'Errand stall',
      )}`
    : null;

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <PageHeader
        title="Support"
        description="Talk to Errand, or find the answer here."
        info="Errand support can see your stall, your orders and your payouts, so you do not have to explain the whole history. Anything you send on WhatsApp reaches the same people as the phone line."
      />

      <Card as="section" className="flex flex-col gap-4">
        <div>
          <CardTitle>Talk to us</CardTitle>
          <CardMeta>
            {[
              stall ? `We will already know you as ${stall}.` : 'A person, not a robot.',
              support.responseTime,
            ]
              .filter(Boolean)
              .join(' ')}
          </CardMeta>
        </div>

        {wa || tel || mail ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            {wa && (
              <Button asChild size="lg" className="w-full sm:w-auto">
                <a href={wa} target="_blank" rel="noreferrer">
                  <MessageCircleIcon />
                  WhatsApp Errand
                </a>
              </Button>
            )}
            {tel && (
              <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
                <a href={tel}>
                  <PhoneIcon />
                  Call {formatPhone(support.phone)}
                </a>
              </Button>
            )}
            {mail && (
              <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
                <a href={mail}>
                  <MailIcon />
                  Email Errand
                </a>
              </Button>
            )}
          </div>
        ) : (
          <p className="text-body text-text-muted">
            Errand has not published a support number yet. Your Errand contact is still the fastest
            way through.
          </p>
        )}

        {support.hours && (
          <Well className="flex items-center gap-2.5 text-[13.5px]">
            <ClockIcon className="text-text-muted size-4 shrink-0" aria-hidden />
            <span>
              <span className="text-text-muted">Support hours</span>{' '}
              <span className="font-semibold">{support.hours}</span>
            </span>
          </Well>
        )}
      </Card>

      <section className="flex flex-col gap-3">
        <h2 className="text-eyebrow">Questions we get most</h2>
        {SUPPORT_TOPICS.map((topic) => (
          <Card key={topic.question} as="article" padded={false}>
            <details className="group/topic">
              <summary className="rounded-card hover:bg-surface-2 flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 p-5 text-[15px] font-semibold transition-colors lg:p-6 [&::-webkit-details-marker]:hidden">
                {topic.question}
                <span
                  aria-hidden
                  className="text-text-muted shrink-0 text-[18px] font-normal leading-none group-open/topic:hidden"
                >
                  +
                </span>
                <span
                  aria-hidden
                  className="text-text-muted hidden shrink-0 text-[18px] font-normal leading-none group-open/topic:block"
                >
                  −
                </span>
              </summary>
              <div className="flex flex-col gap-3 px-5 pb-5 lg:px-6 lg:pb-6">
                {topic.answer.map((paragraph) => (
                  <p key={paragraph} className="text-body text-text-muted text-pretty">
                    {paragraph}
                  </p>
                ))}
                {topic.link && (
                  <Button asChild variant="outline" size="lg" className="w-fit">
                    <Link href={topic.link.href as Route}>{topic.link.label}</Link>
                  </Button>
                )}
              </div>
            </details>
          </Card>
        ))}
      </section>
    </div>
  );
}
