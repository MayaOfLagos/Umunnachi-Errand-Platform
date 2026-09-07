'use client';

import * as React from 'react';
import { PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { VendorFormLookups } from '../_lib/queries';
import { VendorFormDialog } from './vendor-form-dialog';

export function NewVendorButton({ lookups }: { lookups: VendorFormLookups }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon />
        New vendor
      </Button>
      <VendorFormDialog lookups={lookups} open={open} onOpenChange={setOpen} />
    </>
  );
}
