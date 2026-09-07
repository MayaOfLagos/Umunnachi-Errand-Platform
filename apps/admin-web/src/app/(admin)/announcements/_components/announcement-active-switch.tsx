'use client';

import * as React from 'react';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { setAnnouncementActive } from '../_lib/actions';
import type { AnnouncementRow } from '../_lib/queries';

/** Inline table-cell toggle: optimistic, rolls back on failure, toasts either way. */
export function AnnouncementActiveSwitch({ row }: { row: AnnouncementRow }) {
  const [pending, startTransition] = React.useTransition();
  const [checked, setChecked] = React.useState(row.is_active ?? false);

  React.useEffect(() => setChecked(row.is_active ?? false), [row.is_active]);

  const onCheckedChange = (next: boolean) => {
    setChecked(next);
    startTransition(async () => {
      const result = await setAnnouncementActive({ id: row.id ?? '', active: next });
      if (!result.ok) {
        setChecked(!next);
        toast.add({ title: "Couldn't update", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: next ? 'Announcement activated' : 'Announcement deactivated',
        description: row.title ?? undefined,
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
      aria-label={checked ? 'Deactivate announcement' : 'Activate announcement'}
    />
  );
}
