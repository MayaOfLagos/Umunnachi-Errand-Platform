'use client';

import * as React from 'react';
import { PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AnnouncementDialog } from './announcement-dialog';

export function NewAnnouncementButton() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon />
        New announcement
      </Button>
      <AnnouncementDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
