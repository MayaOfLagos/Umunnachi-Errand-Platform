'use client';

/**
 * Toasts — react-hot-toast with the Ahịa renderer. One helper, four kinds:
 *
 *   import { toast } from '@/components/ahia/toast';
 *   toast.success('Stall open', { description: 'Customers can see you now.' });
 *   toast.error('Could not open the stall', { description: r.error });
 *   toast.info('Code sent');   toast.warn('Low stock on 3 items');
 *   await toast.promise(save(), { loading: 'Saving…', success: 'Saved', error: 'Could not save' });
 *
 * `<AhiaToaster />` is mounted once in the root layout: bottom-centre on phones,
 * top-right on desktop, 4 s, surface + shadow-pop, radius 10.
 */
import * as React from 'react';
import hot, { Toaster as HotToaster, type Toast as HotToast } from 'react-hot-toast';
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
  XIcon,
} from 'lucide-react';
import { useIsDesktop } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

export type ToastKind = 'success' | 'error' | 'info' | 'warn' | 'loading';

export interface ToastOptions {
  description?: React.ReactNode;
  /** ms; default 4000 (loading toasts stay until replaced). */
  duration?: number;
  id?: string;
  /** A single action, e.g. "Undo" or "View order". */
  action?: { label: string; onClick: () => void };
}

const ICONS: Record<
  ToastKind,
  { Icon: React.ComponentType<{ className?: string }>; tone: string }
> = {
  success: { Icon: CircleCheckIcon, tone: 'text-good' },
  error: { Icon: OctagonXIcon, tone: 'text-danger' },
  info: { Icon: InfoIcon, tone: 'text-accent' },
  warn: { Icon: TriangleAlertIcon, tone: 'text-warn' },
  loading: { Icon: Loader2Icon, tone: 'text-text-muted animate-spin' },
};

function AhiaToast({
  t,
  kind,
  title,
  description,
  action,
}: {
  t: HotToast;
  kind: ToastKind;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: ToastOptions['action'];
}) {
  const { Icon, tone } = ICONS[kind];
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      data-slot="toast"
      data-kind={kind}
      className={cn(
        'rounded-control bg-surface text-text shadow-pop pointer-events-auto flex w-[min(92vw,380px)] items-start gap-3 p-3.5 pr-2.5',
        t.visible
          ? 'animate-in fade-in-0 zoom-in-95 duration-200'
          : 'animate-out fade-out-0 zoom-out-95 duration-150',
      )}
    >
      <Icon className={cn('mt-0.5 size-[18px] shrink-0', tone)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold leading-5">{title}</p>
        {description && (
          <p className="text-text-muted mt-0.5 text-[13px] leading-[1.45]">{description}</p>
        )}
        {action && (
          <button
            type="button"
            onClick={() => {
              action.onClick();
              hot.dismiss(t.id);
            }}
            className="text-accent mt-1.5 text-[13px] font-semibold hover:underline"
          >
            {action.label}
          </button>
        )}
      </div>
      {kind !== 'loading' && (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => hot.dismiss(t.id)}
          className="rounded-control text-text-faint hover:bg-surface-2 hover:text-text grid size-7 shrink-0 place-items-center transition-colors"
        >
          <XIcon className="size-4" />
        </button>
      )}
    </div>
  );
}

function show(kind: ToastKind, title: React.ReactNode, opts: ToastOptions = {}): string {
  return hot.custom(
    (t) => (
      <AhiaToast
        t={t}
        kind={kind}
        title={title}
        description={opts.description}
        action={opts.action}
      />
    ),
    {
      id: opts.id,
      duration: kind === 'loading' ? Infinity : (opts.duration ?? 4000),
    },
  );
}

type Msg<T> = React.ReactNode | ((value: T) => React.ReactNode);
function resolveMsg<T>(m: Msg<T>, v: T): React.ReactNode {
  return typeof m === 'function' ? (m as (value: T) => React.ReactNode)(v) : m;
}

export const toast = {
  success: (title: React.ReactNode, opts?: ToastOptions) => show('success', title, opts),
  error: (title: React.ReactNode, opts?: ToastOptions) => show('error', title, opts),
  info: (title: React.ReactNode, opts?: ToastOptions) => show('info', title, opts),
  warn: (title: React.ReactNode, opts?: ToastOptions) => show('warn', title, opts),
  loading: (title: React.ReactNode, opts?: ToastOptions) => show('loading', title, opts),
  dismiss: (id?: string) => hot.dismiss(id),
  /** Loading → success/error on one toast. Rethrows so callers can still handle the failure. */
  promise: async <T,>(
    promise: Promise<T>,
    msgs: { loading: React.ReactNode; success: Msg<T>; error: Msg<unknown> },
    opts?: Omit<ToastOptions, 'id'>,
  ): Promise<T> => {
    const id = show('loading', msgs.loading);
    try {
      const value = await promise;
      show('success', resolveMsg(msgs.success, value), { ...opts, id });
      return value;
    } catch (e) {
      show('error', resolveMsg(msgs.error, e), { ...opts, id });
      throw e;
    }
  },
};

/** Mount once, in the root layout. */
export function AhiaToaster() {
  const isDesktop = useIsDesktop();
  return (
    <HotToaster
      position={isDesktop ? 'top-right' : 'bottom-center'}
      gutter={8}
      containerStyle={{
        top: 'calc(16px + env(safe-area-inset-top, 0px))',
        right: 16,
        bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
      }}
      toastOptions={{ duration: 4000 }}
    />
  );
}
