import type { Metadata } from 'next';
import { IdCardIcon } from 'lucide-react';
import { Card } from '@/components/oso/surface';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Runner access needed' };

/**
 * Where the middleware sends an account that is signed in but is not a runner.
 *
 * The copy lists what Errand actually needs, because "contact ops" on its own
 * leaves someone standing next to their bike with nothing to do. Restyled onto
 * Ọsọ with the rest of the v4 migration.
 */
export default function UnauthorizedPage() {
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

        <form action="/logout" method="POST">
          <Button type="submit" variant="ghost" block>
            Sign out
          </Button>
        </form>
      </Card>
    </main>
  );
}
