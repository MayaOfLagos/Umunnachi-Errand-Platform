'use client';

/**
 * Search-by-name-or-phone picker for "which person" flows (grant a role, credit a
 * wallet …). Built on the Base UI Combobox primitive (`components/ui/combobox`).
 * The whole user list is loaded once server-side and filtered client-side — the
 * demo has dozens of people, not thousands, so a per-keystroke round trip would be
 * over-engineering. If the directory grows, swap the `items` prop for a debounced
 * server search without touching callers.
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
import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface UserOption {
  /** `profiles.id` / `auth.users.id`. */
  value: string;
  name: string | null;
  phone: string | null;
  email: string | null;
}

export interface UserComboboxProps {
  items: UserOption[];
  value: UserOption | null;
  onChange: (value: UserOption | null) => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  invalid?: boolean;
}

const isSame = (a: UserOption, b: UserOption) => a.value === b.value;

/**
 *   const [user, setUser] = useState<UserOption | null>(null);
 *   <UserCombobox items={userOptions} value={user} onChange={setUser} placeholder="Search name or phone…" />
 */
export function UserCombobox({
  items,
  value,
  onChange,
  placeholder = 'Search name or phone…',
  disabled,
  id,
  invalid,
}: UserComboboxProps) {
  return (
    <Combobox<UserOption>
      items={items}
      value={value}
      onValueChange={onChange}
      isItemEqualToValue={isSame}
      itemToStringLabel={(item) => item?.name ?? item?.phone ?? item?.email ?? ''}
      disabled={disabled}
    >
      <ComboboxInput
        id={id}
        placeholder={placeholder}
        showClear
        aria-invalid={invalid || undefined}
        className={cn('w-full')}
      />
      <ComboboxContent>
        <ComboboxEmpty>No matching person.</ComboboxEmpty>
        <ComboboxList>
          {(item: UserOption) => (
            <ComboboxItem key={item.value} value={item}>
              <Avatar size="sm">
                <AvatarFallback className="text-[10px] font-medium">
                  {initials(item.name)}
                </AvatarFallback>
              </Avatar>
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{item.name?.trim() || 'Unnamed'}</span>
                <span className="text-muted-foreground truncate text-xs">
                  {item.phone ?? item.email ?? 'No contact on file'}
                </span>
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
