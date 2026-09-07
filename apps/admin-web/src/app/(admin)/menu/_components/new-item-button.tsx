'use client';

import * as React from 'react';
import { PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MenuItemDialog, type MenuItemVendorOption } from '@/components/commerce/menu-item-dialog';

export function NewItemButton({ vendors }: { vendors: MenuItemVendorOption[] }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon />
        Add item
      </Button>
      <MenuItemDialog vendors={vendors} open={open} onOpenChange={setOpen} />
    </>
  );
}
