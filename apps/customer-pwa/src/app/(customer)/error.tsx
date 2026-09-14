'use client';

import { useEffect } from 'react';
import { CloudOff } from 'lucide-react';
import { MessageScreen, MessageActionQuiet } from '@/components/message-screen';

/**
 * Error boundary for the whole `(customer)` group. The app had none, so a
 * failed read fell through to the framework's default page.
 *
 * It matters most for the catalogue: a broken view or a revoked grant used to
 * come back as an empty array, and an empty catalogue renders as "Everywhere is
 * shut" — the town closed, rather than the shop broken. The readers in
 * `lib/catalogue/queries.ts` throw instead, and this is what the customer sees.
 *
 * It shares its shell with the two not-found screens; it was drawn in `text-2xl`
 * and `text-sm`, neither of which is in the type scale. And the sentence that
 * ends "tell Errand support" now has support next to it, because a screen that
 * names the thing to do and does not offer it is asking the customer to go and
 * find it while the app is broken.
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
    <MessageScreen
      icon={CloudOff}
      title="This did not load"
      actions={
        <>
          <button
            type="button"
            onClick={() => reset()}
            className="text-body shadow-glow inline-flex h-11 w-full items-center justify-center rounded-xl bg-orange-500 px-5 font-semibold text-white transition active:scale-[0.98] sm:w-auto"
          >
            Try again
          </button>
          <MessageActionQuiet href="/support">Get help</MessageActionQuiet>
        </>
      }
    >
      Something went wrong on our side, not on your phone. Try again — if it keeps happening, tell
      Errand support.
    </MessageScreen>
  );
}
