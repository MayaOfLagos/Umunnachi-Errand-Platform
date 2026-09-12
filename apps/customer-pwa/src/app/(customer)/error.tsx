'use client';

import { useEffect } from 'react';
import { CloudOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Error boundary for the whole `(customer)` group. The app had none, so a
 * failed read fell through to the framework's default page.
 *
 * It matters most for the catalogue: a broken view or a revoked grant used to
 * come back as an empty array, and an empty catalogue renders as "Everywhere is
 * shut" — the town closed, rather than the shop broken. The readers in
 * `lib/catalogue/queries.ts` throw instead, and this is what the customer sees.
 */
export default function CustomerSegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[customer-pwa] segment error:', error);
  }, [error]);

  return (
    <div className="mx-auto max-w-2xl px-5 py-16 text-center md:px-8">
      <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-cream-100 text-ink-faint">
        <CloudOff className="h-9 w-9" strokeWidth={1.5} />
      </div>
      <h1 className="mt-4 font-display text-2xl font-bold text-ink">This did not load</h1>
      <p className="mt-2 text-sm text-ink-muted">
        Something went wrong on our side, not on your phone. Try again — if it keeps happening,
        tell Errand support.
      </p>
      <Button className="mt-6" onClick={() => reset()}>
        Try again
      </Button>
    </div>
  );
}
