'use client';

/**
 * Why a rider is saying no.
 *
 * This exists because of one line in the design's pre-mortem (§5.4): a rider
 * declining a trip into an area they do not feel safe in and a rider ignoring
 * their phone were scored identically, and acceptance rate is 25 of the 100
 * points that decide dispatch grade. Score them the same and riders learn that
 * the cheap move is to say nothing and let the offer time out — which is worse
 * for the customer, worse for the vendor, and worse for the next rider who gets
 * the job fifteen seconds later than they could have.
 *
 * So: a decline WITH a reason, inside five seconds, does not count against
 * acceptance rate. A timeout still does.
 *
 * Five seconds is the whole design brief for this drawer. One tap opens it, one
 * tap sends it. No confirm step, no "are you sure", no free-text box — a rider
 * at a junction with an engine running is not going to type. The reasons are
 * the ones riders actually give, in the order they actually give them, and the
 * rows are 56px because that is what a thumb finds without looking.
 */
import * as React from 'react';
import {
  BikeIcon,
  CompassIcon,
  CoffeeIcon,
  MapPinOffIcon,
  PackageIcon,
  ShieldAlertIcon,
  type LucideIcon,
} from 'lucide-react';
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Must match the vocabulary `runner_respond_to_offer` validates against. The
 * RPC raises `bad_reason` on anything else, which is deliberate: the reason
 * ends up in a rider's score, so it is not a free-text field a client can put
 * anything into.
 */
export const DECLINE_REASONS = [
  { value: 'too_far', label: 'Too far from me', icon: MapPinOffIcon },
  { value: 'unsafe_area', label: 'I do not feel safe there', icon: ShieldAlertIcon },
  { value: 'vehicle_problem', label: 'Bike problem', icon: BikeIcon },
  { value: 'load_too_big', label: 'Load is too big for me', icon: PackageIcon },
  { value: 'wrong_direction', label: 'Wrong direction for me', icon: CompassIcon },
  { value: 'taking_a_break', label: 'I am taking a break', icon: CoffeeIcon },
] as const satisfies readonly { value: string; label: string; icon: LucideIcon }[];

export type DeclineReason = (typeof DECLINE_REASONS)[number]['value'];

export function DeclineDrawer({
  open,
  onOpenChange,
  onDecline,
  pending,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sends the decline. `null` means the rider would not say, which does count. */
  onDecline: (reason: DeclineReason | null) => void;
  pending: boolean;
}) {
  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
    >
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>Why are you passing on this one?</DrawerTitle>
          {/* One line, deliberately. Two lines cost 24px of the list on a
              360×640 phone, and this is a drawer a rider has five seconds in. */}
          <DrawerDescription>Say why and it will not count against you.</DrawerDescription>
        </DrawerHeader>

        <DrawerBody className="flex flex-col gap-2 pb-1">
          {DECLINE_REASONS.map(({ value, label, icon: Icon }) => (
            <Button
              key={value}
              type="button"
              variant="outline"
              block
              disabled={pending}
              onClick={() => onDecline(value)}
              className={cn('h-14 justify-start gap-3 px-4 text-[16px]')}
            >
              <Icon className="text-ink-3 size-5" strokeWidth={2} aria-hidden />
              {label}
            </Button>
          ))}
        </DrawerBody>

        <DrawerFooter>
          {/* A rider who will not pick a reason still gets to say no. This one
              does count against acceptance rate, and saying so on the button is
              fairer than letting them discover it from a grade drop three weeks
              later. Deliberately the quietest thing here: it is an escape
              hatch, not an option we are recommending, and red would give it
              more weight than the six reasons above it. */}
          <Button
            type="button"
            variant="ghost"
            size="lg"
            block
            disabled={pending}
            onClick={() => onDecline(null)}
          >
            Decline without saying why
          </Button>
          {/* Bordered and last, because the bottom of a phone is the easiest
              place to hit and the easy option should be the harmless one. */}
          <DrawerClose asChild>
            <Button variant="outline" size="lg" block disabled={pending}>
              Go back to the job
            </Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
