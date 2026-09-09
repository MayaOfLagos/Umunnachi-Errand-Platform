import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '@/lib/utils';

/**
 * The shadcn button, restyled by Ọsọ tokens rather than restructured.
 *
 * Two rules carried over from `01-DESIGN.md`:
 *
 * - **Every size is at least 48px tall** (§8). There is no "small" button on
 *   this app; a rider wearing a glove cannot hit a 32px control on a bike. What
 *   varies between sizes is the padding and the label, never the hit area.
 * - **`variant="default"` spends `--signal`** (§4), which is rationed to the
 *   online state, the primary action and the active nav tab. If you are reaching
 *   for amber a fourth time on one screen, you want `outline` or `ghost`.
 *
 * The full-width 64px primary action is `<PrimaryAction />`, not a size here —
 * there is never more than one on screen and it deserves its own component.
 */
const buttonVariants = cva(
  [
    'inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap',
    'rounded-control border border-transparent font-semibold',
    'outline-none transition-colors',
    'disabled:pointer-events-none disabled:opacity-45',
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[18px]",
  ],
  {
    variants: {
      variant: {
        /** The one loud thing. One per screen. */
        default: 'bg-signal text-signal-ink hover:bg-signal/90 active:bg-signal/85',
        /** The everyday button: reads as a control without spending the accent. */
        outline: 'border-edge bg-panel text-ink hover:bg-panel-2 active:bg-panel-2',
        /** Quiet fill, for a second action beside an outline one. */
        secondary: 'bg-panel-2 text-ink hover:bg-edge active:bg-edge',
        ghost: 'text-ink-2 hover:bg-panel-2 hover:text-ink active:bg-panel-2',
        /**
         * Destructive. Never place one of these adjacent to the primary action
         * (§8) — a mis-tap here costs a rider a job or a delivery.
         */
        destructive: 'bg-stop text-white hover:bg-stop/90 active:bg-stop/85',
        /** Text-only destructive, for a Decline that must sit on its own row. */
        'destructive-ghost': 'text-stop hover:bg-stop-wash active:bg-stop-wash',
        link: 'text-ink underline underline-offset-4 hover:no-underline',
      },
      size: {
        /** 48px — the floor. */
        default: 'h-12 px-4 text-[15px]',
        /** 56px, for a call to action that is not *the* primary action. */
        lg: 'h-14 px-5 text-button',
        /** Square, still 48px. An icon button is not an excuse to go smaller. */
        icon: 'size-12',
        'icon-lg': 'size-14',
      },
      /** Fills its row. Stacked buttons on a phone almost always want this. */
      block: { true: 'w-full', false: '' },
    },
    defaultVariants: { variant: 'outline', size: 'default', block: false },
  },
);

export type ButtonProps = React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

function Button({ className, variant, size, block, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      data-variant={variant ?? 'outline'}
      className={cn(buttonVariants({ variant, size, block, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
