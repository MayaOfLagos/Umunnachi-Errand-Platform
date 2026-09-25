import type { Metadata } from 'next';
import { IdCardIcon, MessageCircleIcon, PhoneIcon } from 'lucide-react';
import { Card } from '@/components/oso/surface';
import { Button } from '@/components/ui/button';
import { getSupportLinks } from '@/lib/settings';

export const metadata: Metadata = { title: 'Runner access needed' };

/**
 * Where the middleware sends an account that is signed in but is not a runner.
 *
 * The copy lists what Errand actually needs, and offers the phone/WhatsApp apply
 * links reading support settings (E5/F40) so the applicant can immediately
 * contact ops to complete sign-up.
 */
export default async function UnauthorizedPage() {
  const support = await getSupportLinks('Hello Errand, I am applying to ride for Errand. ');

  return (
    <main className="oso-column flex min-h-svh flex-col justify-center py-10">
      <Card className="flex flex-col gap-4">
        <span
          aria-hidden
          className="bg-panel-2 text-ink-3 rounded-card grid size-14 place-items-center"
        >
          <IdCardIcon className="size-6" strokeWidth={2} />
        </span>

        <div>
          <h1 className="text-page-title text-ink">You are not a runner yet</h1>
          <p className="text-ink-2 mt-2 text-[15px] leading-relaxed">
            This account is signed in, but Errand has not registered it as a runner. Talk to Errand
            to finish signing up — you will need your bike, your plate number, your rider&rsquo;s
            licence and a bank account to be paid into.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          {support.whatsapp && (
            <Button asChild variant="default" block>
              <a href={support.whatsapp} target="_blank" rel="noreferrer">
                <MessageCircleIcon />
                WhatsApp Errand
              </a>
            </Button>
          )}
          {support.tel && (
            <Button asChild variant="outline" block>
              <a href={support.tel}>
                <PhoneIcon />
                Call ops {support.phoneLabel ? `(${support.phoneLabel})` : ''}
              </a>
            </Button>
          )}
          <form action="/logout" method="POST">
            <Button type="submit" variant="ghost" block>
              Sign out
            </Button>
          </form>
        </div>
      </Card>
    </main>
  );
}
