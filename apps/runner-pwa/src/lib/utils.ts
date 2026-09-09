import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * The named type-scale utilities from `globals.css` (`@utility text-button`,
 * `text-figure`, and the rest of §3).
 *
 * They have to be declared here or `cn()` silently eats colours. tailwind-merge
 * only knows Tailwind's own class names; anything else matching `text-*` falls
 * into one generic bucket, so it treats `text-button` (a size) and `text-stop`
 * (a colour) as the same property and keeps whichever lands last in the string.
 * `cva` always emits variant classes before size classes, so the size always
 * won and the variant's colour vanished:
 *
 *     twMerge('text-stop text-button')  // -> 'text-button', colour gone
 *
 * That is how `<Button variant="destructive-ghost" size="lg">` rendered a
 * decline action in plain ink, and why every ConfirmDrawer's Cancel button lost
 * its muted colour. Registering these as font-size members separates the two
 * groups and both classes survive.
 *
 * Add to this list whenever a new named `text-*` utility is added to
 * `globals.css`, or the same bug comes straight back.
 */
const NAMED_TYPE_SCALE = [
  'status',
  'figure',
  'value',
  'label',
  'body',
  'meta',
  'button',
  'card-title',
  'page-title',
] as const;

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: [...NAMED_TYPE_SCALE] }],
    },
  },
});

/** Merge class names, with later Tailwind utilities winning over earlier ones. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
