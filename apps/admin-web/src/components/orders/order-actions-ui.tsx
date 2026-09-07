'use client';

/**
 * One place that decides which order actions are available and renders their dialogs.
 * The list row menu, the row Sheet and the detail-page header all drive the same state:
 * `{ order, action }` in, dialogs out.
 */

import * as React from 'react';
import {
  BikeIcon,
  BanIcon,
  GavelIcon,
  MessageSquarePlusIcon,
  RadioIcon,
  ShieldAlertIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { AddNoteDialog } from './add-note-dialog';
import { CancelOrderDialog } from './cancel-order-dialog';
import { MarkDisputedDialog } from './mark-disputed-dialog';
import { ReassignRunnerDialog } from './reassign-runner-dialog';
import { RedispatchDialog } from './redispatch-dialog';
import { ResolveDisputeDialog } from './resolve-dispute-dialog';
import { canCancel, canReassign, canRedispatch, type OrderRow } from './types';

export type OrderAction = 'note' | 'reassign' | 'redispatch' | 'dispute' | 'resolve' | 'cancel';

export interface OrderActionTarget {
  order: OrderRow;
  action: OrderAction;
}

export interface ActionSpec {
  action: OrderAction;
  label: (order: OrderRow) => string;
  icon: React.ComponentType<{ className?: string }>;
  available: (order: OrderRow) => boolean;
  destructive?: boolean;
}

/** Ordered as an operator works: note first, then move it along, then the heavy ones. */
const ACTIONS: ActionSpec[] = [
  {
    action: 'note',
    label: () => 'Add note',
    icon: MessageSquarePlusIcon,
    available: () => true,
  },
  {
    action: 'reassign',
    label: (o) => (o.runner_id ? 'Reassign runner' : 'Assign runner'),
    icon: BikeIcon,
    available: (o) => canReassign(o.status),
  },
  {
    action: 'redispatch',
    label: () => 'Re-dispatch',
    icon: RadioIcon,
    available: (o) => canRedispatch(o.status),
  },
  {
    action: 'dispute',
    label: () => 'Mark disputed',
    icon: ShieldAlertIcon,
    available: (o) => o.status !== 'disputed',
  },
  {
    action: 'resolve',
    label: () => 'Resolve dispute',
    icon: GavelIcon,
    available: (o) => o.status === 'disputed',
  },
  {
    action: 'cancel',
    label: () => 'Cancel order',
    icon: BanIcon,
    available: (o) => canCancel(o.status),
    destructive: true,
  },
];

export function availableOrderActions(order: OrderRow): ActionSpec[] {
  return ACTIONS.filter((a) => a.available(order));
}

export interface OrderActionMenuItemsProps {
  order: OrderRow;
  onPick: (action: OrderAction) => void;
  /** Rendered above the action items — usually a "View order" link. */
  children?: React.ReactNode;
}

/** `DropdownMenuItem`s for a `DataTable` row menu. */
export function OrderActionMenuItems({ order, onPick, children }: OrderActionMenuItemsProps) {
  const items = availableOrderActions(order);
  return (
    <>
      {children}
      {children && items.length > 0 && <DropdownMenuSeparator />}
      {items.map(({ action, label, icon: Icon, destructive }) => (
        <DropdownMenuItem
          key={action}
          variant={destructive ? 'destructive' : undefined}
          onSelect={() => onPick(action)}
        >
          <Icon />
          {label(order)}
        </DropdownMenuItem>
      ))}
    </>
  );
}

export interface OrderActionButtonsProps {
  order: OrderRow;
  onPick: (action: OrderAction) => void;
  size?: 'sm' | 'default';
}

/** The same actions as buttons, for a detail-page header or a Sheet footer. */
export function OrderActionButtons({ order, onPick, size = 'sm' }: OrderActionButtonsProps) {
  return (
    <>
      {availableOrderActions(order).map(({ action, label, icon: Icon, destructive }) => (
        <Button
          key={action}
          type="button"
          size={size}
          variant={destructive ? 'destructive' : 'outline'}
          onClick={() => onPick(action)}
        >
          <Icon />
          {label(order)}
        </Button>
      ))}
    </>
  );
}

export interface OrderActionDialogsProps {
  target: OrderActionTarget | null;
  onClose: () => void;
  /** `admin_settings.cancellation.refund_pct`, loaded by the page. */
  refundPolicy: Record<string, number>;
  /** Called after a successful action — refresh the route here. */
  onDone?: () => void;
}

/**
 * Every order dialog, mounted once per page. Each stays mounted while closing so its
 * content does not blank mid-animation; `target` decides which one is open.
 */
export function OrderActionDialogs({
  target,
  onClose,
  refundPolicy,
  onDone,
}: OrderActionDialogsProps) {
  // Keep the last order around so a closing dialog still has a name to show.
  const [order, setOrder] = React.useState<OrderRow | null>(target?.order ?? null);
  React.useEffect(() => {
    if (target?.order) setOrder(target.order);
  }, [target]);

  const isOpen = (action: OrderAction) => target?.action === action;
  const close = (open: boolean) => {
    if (!open) onClose();
  };

  return (
    <>
      <AddNoteDialog open={isOpen('note')} onOpenChange={close} order={order} onDone={onDone} />
      <ReassignRunnerDialog
        open={isOpen('reassign')}
        onOpenChange={close}
        order={order}
        onDone={onDone}
      />
      <RedispatchDialog
        open={isOpen('redispatch')}
        onOpenChange={close}
        order={order}
        onDone={onDone}
      />
      <MarkDisputedDialog
        open={isOpen('dispute')}
        onOpenChange={close}
        order={order}
        onDone={onDone}
      />
      <ResolveDisputeDialog
        open={isOpen('resolve')}
        onOpenChange={close}
        order={order}
        onDone={onDone}
      />
      <CancelOrderDialog
        open={isOpen('cancel')}
        onOpenChange={close}
        order={order}
        refundPolicy={refundPolicy}
        onDone={onDone}
      />
    </>
  );
}
