'use client';

/**
 * The online control — the one loud element on Today (`01-DESIGN.md` §9).
 *
 * Optimistic, with a rollback on failure: a rider who taps "go online" and sees
 * nothing happen for two seconds will tap it again, and a double-tap while the
 * first request is still in flight is exactly the kind of race that leaves the
 * UI and the database disagreeing. So the switch flips the instant it is
 * tapped, `runner_set_status` runs behind it, and a failure snaps the toggle
 * back and says why.
 */
import * as React from 'react';
import { ZapIcon } from 'lucide-react';
import { PrimaryAction } from '@/components/oso/primary-action';
import { toast } from '@/components/oso/toast';
import { setStatus } from '../_lib/actions';

export function TodayHero({ initialOnline }: { initialOnline: boolean }) {
  const [isOnline, setIsOnline] = React.useState(initialOnline);
  const [pending, startTransition] = React.useTransition();

  // The server is the truth on every fresh load (a revalidated Today re-renders
  // this component with a new `initialOnline`); local optimism only matters
  // between a tap and the response that confirms or reverts it.
  React.useEffect(() => setIsOnline(initialOnline), [initialOnline]);

  function toggle() {
    if (pending) return;
    const next = !isOnline;
    setIsOnline(next);
    startTransition(async () => {
      const result = await setStatus({ status: next ? 'online' : 'offline' });
      if (!result.ok) {
        setIsOnline(!next);
        toast.error(next ? 'Could not go online' : 'Could not go offline', {
          description: result.error,
        });
        return;
      }
      toast.success(next ? 'You are online' : 'You are offline', {
        description: next ? 'Waiting for a job…' : undefined,
      });
    });
  }

  return (
    <div className="relative">
      <PrimaryAction
        tone={isOnline ? 'signal' : 'outline'}
        icon={isOnline ? undefined : ZapIcon}
        sub={isOnline ? 'Waiting for a job…' : 'Go online to receive jobs.'}
        pending={pending}
        pendingLabel={isOnline ? 'Going online…' : 'Going offline…'}
        onClick={toggle}
        aria-pressed={isOnline}
      >
        {isOnline ? (
          <span className="inline-flex items-center gap-2">
            {/* The slow pulsing dot that confirms a live connection (§9, §10).
                Inline, immediately before the label, so it reads as part of the
                status — pinned to the far left of a button whose text is centred
                it just looks like a stray dot, and the offline state already
                puts its icon inline, so this keeps both states the same shape. */}
            <span aria-hidden className="relative grid size-2.5 shrink-0 place-items-center">
              <span className="bg-signal-ink absolute size-2.5 rounded-full opacity-90" />
              <span className="bg-signal-ink animate-online-pulse absolute size-2.5 rounded-full" />
            </span>
            You are online
          </span>
        ) : (
          'You are offline'
        )}
      </PrimaryAction>
    </div>
  );
}
