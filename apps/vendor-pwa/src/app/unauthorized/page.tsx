import type { Metadata } from 'next';
import { StoreIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrandMark } from '@/components/ahia/logo';
import { Surface } from '@/components/ahia/surface';

export const metadata: Metadata = { title: 'Vendor access required' };

export default function UnauthorizedPage() {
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
            Your phone number signed in, but it is not registered as a vendor. Errand support can
            set up your stall — have your market pitch, phone number and bank details ready.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild className="rounded-control h-11">
            <a href="mailto:support@errand.ng?subject=Register%20my%20stall">
              Ask support to register me
            </a>
          </Button>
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
