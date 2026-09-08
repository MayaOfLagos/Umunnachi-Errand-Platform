'use client';

import * as React from 'react';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ahia/toast';
import type { ActionResult } from '@/lib/actions-types';

export interface AvailabilitySwitchProps {
  checked: boolean;
  /** Runs the actual `vendorAction`. Return value decides whether the switch sticks. */
  onToggle: (next: boolean) => Promise<ActionResult<unknown>>;
  label: string;
  successOn?: string;
  successOff?: string;
  disabled?: boolean;
}

/**
 * The availability switch: flips immediately (optimistic), then rolls back to the
 * previous state — visibly, with a toast explaining why — if the server action fails.
 * The natural failure case is an inventory item at zero stock (`out_of_stock`), but this
 * works the same for any `vendorAction` failure on either kind.
 */
export function AvailabilitySwitch({
  checked,
  onToggle,
  label,
  successOn = 'Available to customers',
  successOff = 'Hidden from customers',
  disabled,
}: AvailabilitySwitchProps) {
  const [value, setValue] = React.useState(checked);
  const [pending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (!pending) setValue(checked);
  }, [checked, pending]);

  const handle = (next: boolean) => {
    const previous = value;
    setValue(next);
    startTransition(async () => {
      const result = await onToggle(next);
      if (!result.ok) {
        setValue(previous);
        toast.error('Could not update availability', { description: result.error });
        return;
      }
      toast.success(next ? successOn : successOff);
    });
  };

  return (
    <Switch
      checked={value}
      onCheckedChange={handle}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      aria-label={label}
    />
  );
}
