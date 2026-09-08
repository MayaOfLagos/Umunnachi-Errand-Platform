'use client';

import * as React from 'react';
import { PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RequirementDialog } from './requirement-dialog';

export function NewRequirementButton() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon />
        New requirement
      </Button>
      <RequirementDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
