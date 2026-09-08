'use client';

import * as React from 'react';
import { PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PlanDialog } from './plan-dialog';

export function NewPlanButton() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon />
        New plan
      </Button>
      <PlanDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
