import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge decides what a `text-*` class means by looking the value up.
 * Sizes it knows (`sm`, `lg`, `2xl`) are font sizes; anything it has never
 * heard of falls through to the colour group. So the customer app's type scale
 * (`text-body`, `text-display-md`, `text-caption`, ...) was being read as a
 * colour, and `cn('text-body', 'text-white')` kept one of them - the Call
 * button on a rider card was a black slab with no word on it, and every chip
 * in the app computed 16px. A bracketed `text-[15px]` survived because a
 * length parses as a size; a named token does not. Found by the finishing
 * sweep's Lot C (docs/customer-build/06-REQUESTS.md).
 *
 * Any app that names a font size in its Tailwind config adds it here.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'display-2xl',
            'display-2xl-lg',
            'display-xl',
            'display-xl-lg',
            'display-lg',
            'display-lg-lg',
            'display-md',
            'display-sm',
            'body',
            'body-lg',
            'body-sm',
            'caption',
            'nav',
          ],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
