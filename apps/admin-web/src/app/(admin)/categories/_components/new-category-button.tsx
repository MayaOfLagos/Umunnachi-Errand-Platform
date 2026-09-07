'use client';

import * as React from 'react';
import { PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CategoryDialog } from './category-dialog';

export function NewCategoryButton() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon />
        New category
      </Button>
      <CategoryDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
