'use client';

import * as React from 'react';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { setMenuItemAvailability } from './menu-item-actions';
import type { MenuItemKind } from './types';

export interface MenuAvailabilitySwitchProps {
  kind: MenuItemKind;
  id: string;
  name: string;
  available: boolean;
  vendorId?: string;
}

/** Inline table-cell toggle: optimistic, rolls back on failure, toasts either way. */
export function MenuAvailabilitySwitch({
  kind,
  id,
  name,
  available,
  vendorId,
}: MenuAvailabilitySwitchProps) {
  const [pending, startTransition] = React.useTransition();
  const [checked, setChecked] = React.useState(available);

  React.useEffect(() => setChecked(available), [available]);

  const onCheckedChange = (next: boolean) => {
    setChecked(next);
    startTransition(async () => {
      const result = await setMenuItemAvailability({ kind, id, available: next, vendorId });
      if (!result.ok) {
        setChecked(!next);
        toast.add({ title: "Couldn't update", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: next ? 'Item available' : 'Item marked unavailable',
        description: name,
        type: 'success',
      });
    });
  };

  return (
    <Switch
      checked={checked}
      disabled={pending}
      onCheckedChange={onCheckedChange}
      onClick={(e) => e.stopPropagation()}
      aria-label={checked ? `Mark ${name} unavailable` : `Mark ${name} available`}
    />
  );
}
