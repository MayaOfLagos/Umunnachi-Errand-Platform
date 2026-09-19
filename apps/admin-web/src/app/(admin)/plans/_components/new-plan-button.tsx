'use client';

import * as React from 'react';
import { PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PlanDialog, type PlanFeatureUniverses } from './plan-dialog';

export interface NewPlanButtonProps {
  features: PlanFeatureUniverses;
  boostCeiling: number | null;
}

export function NewPlanButton({ features, boostCeiling }: NewPlanButtonProps) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon />
        New plan
      </Button>
      <PlanDialog
        open={open}
        onOpenChange={setOpen}
        features={features}
        boostCeiling={boostCeiling}
      />
    </>
  );
}
