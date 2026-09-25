import type { Metadata } from 'next';
import Link from 'next/link';
import type { Route } from 'next';
import { ChevronDownIcon, ClockIcon, MailIcon, MessageCircleIcon, PhoneIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/oso/page-header';
import { Card, SectionLabel, Well } from '@/components/oso/surface';
import { formatPhone } from '@/lib/format';
import { getRunnerContext } from '@/lib/runner';
import { getSupportContact, telHref, whatsappHref } from '@/lib/settings';
import { SUPPORT_TOPICS } from './_lib/topics';

export const metadata: Metadata = { title: 'Support' };

/**
 * Where a rider goes when the screen in front of them has no answer.
 *
 * The one loud thing (§2) is WhatsApp — it works on a bad line, it costs a
 * rider almost no data, and it leaves a record of what was said. Call sits
 * beside it as an outline control rather than a second amber button. The
 * questions below are all quiet, folded shut, so the page opens on the two
 * ways to reach a person and nothing else.
 *
 * The number and the hours come from the public `support.*` settings ops
 * control, never from a constant here: a line that has changed and a screen
 * that still shows the old one is worse than no screen.
 */
export default async function SupportPage() {
  const [support, ctx] = await Promise.all([getSupportContact(), getRunnerContext()]);
  const name =
    (ctx?.user?.user_metadata?.display_name as string | undefined)?.split(' ')[0] ?? null;
  const wa = whatsappHref(
    support.whatsapp,
    name ? `Hello Errand, this is ${name}, a rider. ` : 'Hello Errand, I am a rider. ',
  );
  const tel = support.isCallOpen ? telHref(support.phone) : null;
  // `support.email` holds a sample until the owner's domain is bought (owner
  // answer F27a); empty draws no button rather than a dead address (P8/W2).
  const mail = support.email
    ? `mailto:${support.email}?subject=${encodeURIComponent(
        name ? `Errand rider: ${name}` : 'Errand rider',
      )}`
    : null;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Support"
        description="Talk to Errand, or find the answer here."
        info="Errand support can see your account, your trips and your wallet, so you do not have to explain the whole day. WhatsApp reaches the same people as the phone line and works on a weak network."
      />

      <Card className="flex flex-col gap-3">
        {/* What ops promise about how fast they answer, in their own words.
            Cleared, the line is not drawn at all. */}
        {support.responseTime && (
          <p className="text-ink-2 text-[14px] leading-relaxed">{support.responseTime}</p>
        )}
        {wa || tel || mail ? (
          <>
            {wa && (
              <Button asChild variant="default" size="lg" block>
                <a href={wa} target="_blank" rel="noreferrer">
                  <MessageCircleIcon />
                  WhatsApp Errand
                </a>
              </Button>
            )}
            {tel && (
              <Button asChild variant="outline" size="lg" block>
                <a href={tel}>
                  <PhoneIcon />
                  Call {formatPhone(support.phone)}
                </a>
              </Button>
            )}
            {mail && (
              <Button asChild variant="outline" size="lg" block>
                <a href={mail}>
                  <MailIcon />
                  Email Errand
                </a>
              </Button>
            )}
          </>
        ) : (
          <p className="text-ink-2 text-[15px] leading-relaxed">
            Errand has not published a support number yet. Ask the person who signed you up.
          </p>
        )}

        {(support.hours || (support.open && support.close)) && (
          <Well className="flex items-center gap-2.5 text-[14px]">
            <ClockIcon className="text-ink-3 size-[18px] shrink-0" strokeWidth={2} aria-hidden />
            <span className="min-w-0">
              <span className="text-ink-2">Open</span>{' '}
              <span className="text-ink font-semibold">
                {support.hours ?? `${support.open} – ${support.close}`}
              </span>
              {!support.isCallOpen && (
                <span className="text-ink-3 ml-2 text-xs">· Phone lines closed</span>
              )}
            </span>
          </Well>
        )}
      </Card>

      <section>
        <SectionLabel>Questions riders ask</SectionLabel>
        <div className="flex flex-col gap-2.5">
          {SUPPORT_TOPICS.map((topic) => (
            <Card key={topic.question} as="article" padded={false}>
              <details className="group/topic">
                <summary className="rounded-card hover:bg-panel-2 flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 p-4 text-[15px] font-semibold transition-colors [&::-webkit-details-marker]:hidden">
                  {topic.question}
                  <ChevronDownIcon
                    className="text-ink-3 size-5 shrink-0 transition-transform group-open/topic:rotate-180"
                    strokeWidth={2}
                    aria-hidden
                  />
                </summary>
                <div className="flex flex-col gap-3 px-4 pb-4">
                  {topic.answer.map((paragraph) => (
                    <p key={paragraph} className="text-ink-2 text-[15px] leading-relaxed">
                      {paragraph}
                    </p>
                  ))}
                  {topic.link && (
                    <Button asChild variant="outline" className="w-fit">
                      <Link href={topic.link.href as Route}>{topic.link.label}</Link>
                    </Button>
                  )}
                </div>
              </details>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
