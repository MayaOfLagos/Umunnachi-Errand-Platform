import type { Metadata } from 'next';
import { Compass } from 'lucide-react';
import { MessageScreen, MessageAction } from '@/components/message-screen';

/**
 * A URL that matches no route in the app at all.
 *
 * `(customer)/not-found.tsx` catches every `notFound()` raised inside the
 * customer group, but a route group is not a path segment, so a mistyped or
 * stale address — `/vendors/uche`, an old `/help` link, anything a WhatsApp
 * message mangled — matched nothing and fell through to Next's own page:
 * "404 · This page could not be found", black on white, no fonts, no way back.
 * Measured on this build at `/this-route-does-not-exist` with a signed-in
 * session.
 *
 * It renders under the root layout rather than the customer shell, so there is
 * no bottom nav here and the button is the only way out. That is why there is
 * one and why it is the loud one.
 */
export const metadata: Metadata = { title: 'Page not found · Errand' };

export default function RootNotFound() {
  return (
    <MessageScreen
      icon={Compass}
      title="There is nothing at this address"
      actions={<MessageAction href="/">Take me to Errand</MessageAction>}
    >
      The link has a part in it that Errand does not know. Check it against the message it came in,
      or start from the shop.
    </MessageScreen>
  );
}
