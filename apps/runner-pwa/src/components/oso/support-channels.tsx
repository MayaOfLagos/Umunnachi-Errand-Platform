/**
 * Errand support's channels inside a sentence: "WhatsApp support or call +234 801 234 5678".
 *
 * Server-safe (no hooks), so a server page and a client drawer draw it the same way.
 * A channel ops have not set is left out, and with neither set it renders nothing: the
 * caller checks `hasSupportLinks` and says something else rather than show a dead line.
 * The links come from `getSupportLinks` (`lib/settings.ts`); this file holds no number.
 */
import * as React from 'react';
import type { SupportLinks } from '@/lib/support';
import { cn } from '@/lib/utils';

export function SupportChannels({
  support,
  capitalize = true,
  linkClassName,
}: {
  support: SupportLinks;
  /** Start with a capital when the links open the sentence. */
  capitalize?: boolean;
  linkClassName?: string;
}) {
  const items: { href: string; label: string; external: boolean }[] = [];
  if (support.whatsapp) {
    items.push({ href: support.whatsapp, label: 'WhatsApp support', external: true });
  }
  if (support.tel && support.phoneLabel) {
    items.push({ href: support.tel, label: `call ${support.phoneLabel}`, external: false });
  }
  if (items.length === 0) return null;

  return (
    <>
      {items.map((item, i) => {
        const label =
          i === 0 && capitalize
            ? item.label.charAt(0).toUpperCase() + item.label.slice(1)
            : item.label;
        return (
          <React.Fragment key={item.href}>
            {i > 0 && ' or '}
            <a
              href={item.href}
              // A phone number broken across two lines is misread; each link stays whole.
              className={cn('whitespace-nowrap', linkClassName)}
              {...(item.external ? { target: '_blank', rel: 'noreferrer' } : {})}
            >
              {label}
            </a>
          </React.Fragment>
        );
      })}
    </>
  );
}
