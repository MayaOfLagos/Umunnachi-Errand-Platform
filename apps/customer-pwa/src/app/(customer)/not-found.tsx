import { MapPinOff } from 'lucide-react';
import { MessageScreen, MessageAction, MessageActionQuiet } from '@/components/message-screen';

/**
 * Anything in the customer app that calls `notFound()`.
 *
 * There was no `not-found.tsx` anywhere under `app/`, so every one of those
 * calls fell through to Next's own page — "404 · This page could not be found",
 * black on cream, outside the shell, with no way back. Two of them are reachable
 * by a customer holding a real link:
 *
 *   * `/vendor/<id>` for a stall whose status is now `suspended` or
 *     `pending_review`. `vendors_public_read` shows customers only `open` and
 *     `closed` stalls, so a link somebody shared on WhatsApp last week stops
 *     resolving the moment ops suspend that stall — and a stall link is the
 *     single most shared URL this app has.
 *   * `/category/<slug>` for a slug that is not a vendor category, or one ops
 *     have switched off.
 *
 * So it is written for the first case and true for the second: it does not
 * guess which stall, it does not say "vendor", and it offers the two things a
 * customer who wanted something from a shop can actually do next.
 *
 * A URL matching no route at all never reaches this file — a route group does
 * not catch those — which is what `app/not-found.tsx` is for.
 */
export default function CustomerNotFound() {
  return (
    <MessageScreen
      icon={MapPinOff}
      title="This one is not here"
      actions={
        <>
          <MessageAction href="/">Back to the shop</MessageAction>
          <MessageActionQuiet href="/errand/new">Send a runner</MessageActionQuiet>
        </>
      }
    >
      The link may be old, or the stall behind it has stopped trading on Errand. Nothing was wrong
      with your tap.
    </MessageScreen>
  );
}
