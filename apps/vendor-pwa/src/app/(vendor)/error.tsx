'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ahia/states';

/**
 * Route-segment error boundary for the whole `(vendor)` group. Next calls this with the
 * thrown error and a `reset()` that re-renders the segment — Ahịa's own error surface,
 * never the framework default.
 */
export default function VendorSegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error('[vendor-pwa] segment error:', error);
  }, [error]);

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <ErrorState
        title="Something went wrong"
        message="This page hit a snag on our side. Try again — if it keeps happening, tell Errand support."
        action={<Button onClick={() => reset()}>Try again</Button>}
      />
    </div>
  );
}
