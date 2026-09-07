'use client';

/**
 * Runner picker for "Reassign runner". Shows availability, rating and whether the runner is
 * already carrying something, because reassigning a stuck order sometimes means pulling a
 * runner off another job — the operator should see that before they do it.
 *
 * The fleet is dozens of people, so the list is loaded once and filtered in the browser.
 */

import * as React from 'react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
import { StatusBadge } from '@/components/admin/status-badge';
import { initials } from '@/lib/format';
import type { RunnerOption } from './order-actions';

export interface RunnerComboboxProps {
  items: RunnerOption[];
  value: RunnerOption | null;
  onChange: (value: RunnerOption | null) => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  invalid?: boolean;
}

const isSame = (a: RunnerOption, b: RunnerOption) => a.value === b.value;

export function RunnerCombobox({
  items,
  value,
  onChange,
  placeholder = 'Search a runner by name or phone…',
  disabled,
  id,
  invalid,
}: RunnerComboboxProps) {
  return (
    <Combobox<RunnerOption>
      items={items}
      value={value}
      onValueChange={onChange}
      isItemEqualToValue={isSame}
      itemToStringLabel={(item) => item?.name ?? item?.phone ?? ''}
      disabled={disabled}
    >
      <ComboboxInput
        id={id}
        placeholder={placeholder}
        showClear
        aria-invalid={invalid || undefined}
        className="w-full"
      />
      <ComboboxContent>
        <ComboboxEmpty>No runner matches that.</ComboboxEmpty>
        <ComboboxList>
          {(item: RunnerOption) => (
            <ComboboxItem key={item.value} value={item}>
              <Avatar size="sm">
                <AvatarFallback className="text-[10px] font-medium">
                  {initials(item.name)}
                </AvatarFallback>
              </Avatar>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{item.name?.trim() || 'Unnamed runner'}</span>
                <span className="text-muted-foreground truncate text-xs">
                  {[
                    item.phone,
                    item.rating != null ? `${item.rating.toFixed(1)}★` : null,
                    item.activeOrderRef ? `on #${item.activeOrderRef}` : null,
                    item.villageName,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'No contact on file'}
                </span>
              </span>
              <StatusBadge kind="runner" value={item.status} />
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
