'use client';

import * as React from 'react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import { useIsDesktop } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

const DesktopContext = React.createContext(true);

export interface ResponsiveDialogProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

/**
 * `Dialog` at `md` and up, bottom `Drawer` below — one set of subcomponents for both.
 * Always include a `ResponsiveDialogTitle` (screen readers need it).
 *
 *   <ResponsiveDialog open={open} onOpenChange={setOpen}>
 *     <ResponsiveDialogTrigger asChild><Button>Add item</Button></ResponsiveDialogTrigger>
 *     <ResponsiveDialogContent>
 *       <ResponsiveDialogHeader>
 *         <ResponsiveDialogTitle>Add a menu item</ResponsiveDialogTitle>
 *         <ResponsiveDialogDescription>Customers see it as soon as you save.</ResponsiveDialogDescription>
 *       </ResponsiveDialogHeader>
 *       <ResponsiveDialogBody><form id="item-form">…</form></ResponsiveDialogBody>
 *       <ResponsiveDialogFooter>
 *         <ResponsiveDialogClose asChild><Button variant="outline">Cancel</Button></ResponsiveDialogClose>
 *         <Button type="submit" form="item-form">Save item</Button>
 *       </ResponsiveDialogFooter>
 *     </ResponsiveDialogContent>
 *   </ResponsiveDialog>
 */
export function ResponsiveDialog({ children, ...props }: ResponsiveDialogProps) {
  const isDesktop = useIsDesktop();
  return (
    <DesktopContext.Provider value={isDesktop}>
      {isDesktop ? <Dialog {...props}>{children}</Dialog> : <Drawer {...props}>{children}</Drawer>}
    </DesktopContext.Provider>
  );
}

export function useResponsiveDialogIsDesktop(): boolean {
  return React.useContext(DesktopContext);
}

export function ResponsiveDialogTrigger(props: React.ComponentProps<typeof DialogTrigger>) {
  const isDesktop = React.useContext(DesktopContext);
  return isDesktop ? <DialogTrigger {...props} /> : <DrawerTrigger {...props} />;
}

export function ResponsiveDialogClose(props: React.ComponentProps<typeof DialogClose>) {
  const isDesktop = React.useContext(DesktopContext);
  return isDesktop ? <DialogClose {...props} /> : <DrawerClose {...props} />;
}

export interface ResponsiveDialogContentProps {
  className?: string;
  /** Desktop only: the ✕ in the corner (default true). Drawers use the handle. */
  showCloseButton?: boolean;
  children: React.ReactNode;
}

export function ResponsiveDialogContent({
  className,
  showCloseButton = true,
  children,
}: ResponsiveDialogContentProps) {
  const isDesktop = React.useContext(DesktopContext);
  if (isDesktop) {
    return (
      <DialogContent
        showCloseButton={showCloseButton}
        className={cn('max-h-[calc(100dvh-2rem)] grid-rows-[auto_1fr_auto] p-5', className)}
      >
        {children}
      </DialogContent>
    );
  }
  return (
    <DrawerContent className={cn('pb-safe max-h-[88dvh]', className)}>{children}</DrawerContent>
  );
}

export function ResponsiveDialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  const isDesktop = React.useContext(DesktopContext);
  return isDesktop ? (
    <DialogHeader className={className} {...props} />
  ) : (
    <DrawerHeader className={cn('text-left', className)} {...props} />
  );
}

export function ResponsiveDialogTitle(props: React.ComponentProps<typeof DialogTitle>) {
  const isDesktop = React.useContext(DesktopContext);
  const className = cn('text-[17px] font-semibold', props.className);
  return isDesktop ? (
    <DialogTitle {...props} className={className} />
  ) : (
    <DrawerTitle {...props} className={className} />
  );
}

export function ResponsiveDialogDescription(props: React.ComponentProps<typeof DialogDescription>) {
  const isDesktop = React.useContext(DesktopContext);
  return isDesktop ? <DialogDescription {...props} /> : <DrawerDescription {...props} />;
}

/** Scrollable middle: forms, lists, previews. */
export function ResponsiveDialogBody({ className, ...props }: React.ComponentProps<'div'>) {
  const isDesktop = React.useContext(DesktopContext);
  return (
    <div
      data-slot="responsive-dialog-body"
      className={cn(
        'flex min-h-0 flex-col gap-4 overflow-y-auto',
        isDesktop ? '-mx-5 px-5' : 'px-4 pb-2',
        className,
      )}
      {...props}
    />
  );
}

export function ResponsiveDialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  const isDesktop = React.useContext(DesktopContext);
  return isDesktop ? (
    <DialogFooter className={cn('-mx-5 -mb-5', className)} {...props} />
  ) : (
    // Reverse so the primary (last child, as in the Dialog footer) sits on top on a phone.
    <DrawerFooter className={cn('flex-col-reverse', className)} {...props} />
  );
}
