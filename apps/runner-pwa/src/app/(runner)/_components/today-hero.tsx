'use client';

/**
 * The status card — the one loud element on Today (`01-DESIGN.md` §9), now a
 * composed card rather than a lone button floating on the ground.
 *
 * The card carries: a quiet "Status" label, the state itself at display scale
 * with a live dot, the online control, and a footer row with where the rider
 * is and how long they have been on. That footer is what turns a toggle into
 * an instrument — a rider glancing down sees *Online · Nkwelle · 2h 14m*, which
 * is the whole story in one line.
 *
 * Optimistic with a rollback, as before: the switch flips the instant it is
 * tapped, `runner_set_status` runs behind it, and a failure snaps it back and
 * says why.
 */
import * as React from 'react';
import { ClockIcon, MapPinIcon, PowerIcon, ZapIcon } from 'lucide-react';
import { Card } from '@/components/oso/surface';
import { PrimaryAction } from '@/components/oso/primary-action';
import { toast } from '@/components/oso/toast';
import { cn } from '@/lib/utils';
import { setStatus } from '../_lib/actions';

export function TodayHero({
  initialOnline,
  village,
  onlineSince,
}: {
  initialOnline: boolean;
  village?: string | null;
  onlineSince?: string | null;
}) {
  const [isOnline, setIsOnline] = React.useState(initialOnline);
  const [pending, startTransition] = React.useTransition();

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
    <Card data-slot="status-card" className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-label">Status</p>
          <p
            className={cn(
              'text-status mt-1.5 flex items-center gap-2.5',
              isOnline ? 'text-go-ink' : 'text-ink',
            )}
          >
            <StatusDot online={isOnline} />
            {isOnline ? 'Online' : 'Offline'}
          </p>
          <p className="text-ink-2 mt-1 text-[14.5px]">
            {isOnline ? 'Waiting for a job…' : 'Go online to receive jobs.'}
          </p>
        </div>
        <span
          aria-hidden
          className={cn(
            'grid size-11 shrink-0 place-items-center rounded-[13px] transition-colors',
            isOnline ? 'bg-go-wash text-go-ink' : 'bg-ink-wash text-ink-3',
          )}
        >
          <PowerIcon className="size-[21px]" strokeWidth={2.25} />
        </span>
      </div>

      <PrimaryAction
        tone={isOnline ? 'outline' : 'signal'}
        icon={isOnline ? PowerIcon : ZapIcon}
        pending={pending}
        pendingLabel={isOnline ? 'Going offline…' : 'Going online…'}
        onClick={toggle}
        aria-pressed={isOnline}
      >
        {isOnline ? 'Go offline' : 'Go online'}
      </PrimaryAction>

      {(village || (isOnline && onlineSince)) && (
        <div className="border-edge text-ink-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t pt-3.5 text-[14px] font-medium">
          {village && (
            <span className="inline-flex items-center gap-1.5">
              <MapPinIcon className="text-ink-3 size-4" strokeWidth={2.25} aria-hidden />
              {village}
            </span>
          )}
          {isOnline && onlineSince && <OnlineFor since={onlineSince} />}
        </div>
      )}
    </Card>
  );
}

/** The live dot: solid when online with the slow pulse behind it, hollow when off. */
function StatusDot({ online }: { online: boolean }) {
  if (!online) {
    return <span aria-hidden className="border-ink-3 size-3 shrink-0 rounded-full border-2" />;
  }
  return (
    <span aria-hidden className="relative grid size-3 shrink-0 place-items-center">
      <span className="bg-go absolute size-3 rounded-full" />
      <span className="bg-go animate-online-pulse absolute size-3 rounded-full" />
    </span>
  );
}

/**
 * "Online 2h 14m" — ticks once a minute so it stays honest without re-rendering
 * the page.
 *
 * `now` starts null rather than `Date.now()`. Seeding it with a clock reads a
 * different value on the server than it does a moment later in the browser, and
 * when that straddles a minute boundary React reports a hydration text
 * mismatch and throws the tree away. Nothing renders until the effect runs, so
 * the first paint is identical on both sides.
 */
function OnlineFor({ since }: { since: string }) {
  const [now, setNow] = React.useState<number | null>(null);
  React.useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  // The icon lives in here too, so it never sits alone next to nothing on the
  // frame before this mounts.
  if (now === null) return null;
  const mins = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return (
    <span className="inline-flex items-center gap-1.5">
      <ClockIcon className="text-ink-3 size-4" strokeWidth={2.25} aria-hidden />
      Online {h > 0 ? `${h}h ${m}m` : `${m}m`}
    </span>
  );
}
