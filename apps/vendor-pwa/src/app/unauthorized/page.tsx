import type { Metadata } from 'next';
import { MessageCircleIcon, PhoneIcon, StoreIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrandMark } from '@/components/ahia/logo';
import { Surface } from '@/components/ahia/surface';
import { getSupportLinks } from '@/lib/settings';

export const metadata: Metadata = { title: 'Vendor access required' };

/**
 * A phone that signed in but owns no stall. The people who land here are sole traders
 * without a CAC certificate, so the way through is WhatsApp or a call to the support
 * line ops publish in `support.*` settings, never an email address. A channel that is
 * not set draws no button.
 */
export default async function UnauthorizedPage() {
  const support = await getSupportLinks('Hello Errand, please register my stall. ');

  return (
    <main className="pt-safe pb-safe mx-auto flex min-h-svh w-full max-w-md flex-col justify-center px-4 py-10">
      <ErrandMark className="mb-6 size-10" />
      <Surface as="section" className="flex flex-col gap-4">
        <span className="rounded-card bg-accent-soft text-accent grid size-12 place-items-center">
          <StoreIcon className="size-5" />
        </span>
        <div>
          <h1 className="text-page-title">This account has no stall yet</h1>
          <p className="text-body text-text-muted mt-2">
            Your phone number signed in, but it is not registered as a vendor. Listing your stall is
            free (₦0 activation fee). Errand support can set up your stall — have your market pitch,
            phone number and bank details ready.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          {support.whatsapp && (
            <Button asChild className="rounded-control h-11">
              <a href={support.whatsapp} target="_blank" rel="noreferrer">
                <MessageCircleIcon />
                WhatsApp support
              </a>
            </Button>
          )}
          {support.tel && (
            <Button
              asChild
              variant={support.whatsapp ? 'outline' : 'default'}
              className="rounded-control h-11"
            >
              <a href={support.tel}>
                <PhoneIcon />
                Call support
              </a>
            </Button>
          )}
          <form action="/logout" method="POST" className="contents">
            <Button type="submit" variant="outline" className="rounded-control h-11">
              Sign out
            </Button>
          </form>
        </div>
      </Surface>
    </main>
  );
}
