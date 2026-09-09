'use client';

/**
 * Toasts — `react-hot-toast` with the Ọsọ renderer, matching the vendor app's
 * API so nobody has to learn a second one.
 *
 *   import { toast } from '@/components/oso/toast';
 *   toast.success('You are online', { description: 'Waiting for a job…' });
 *   toast.error('Could not go online', { description: r.error });
 *
 * `<OsoToaster />` is mounted once in the root layout, bottom-centre and **above
 * the footer nav** — a toast that lands under the nav is a toast a rider never
 * reads.
 */
import type { ComponentType, ReactNode } from 'react';
import hot, { Toaster as HotToaster, type Toast as HotToast } from 'react-hot-toast';
import { CircleCheckIcon, InfoIcon, OctagonXIcon, TriangleAlertIcon, XIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ToastKind = 'success' | 'error' | 'info' | 'warn';

export interface ToastOptions {
  description?: ReactNode;
  /** ms; default 4500 — a little longer than the vendor's, for a moving rider. */
  duration?: number;
  id?: string;
  action?: { label: string; onClick: () => void };
}

const ICONS: Record<ToastKind, { Icon: ComponentType<{ className?: string }>; tone: string }> = {
  success: { Icon: CircleCheckIcon, tone: 'text-go' },
  error: { Icon: OctagonXIcon, tone: 'text-stop' },
  info: { Icon: InfoIcon, tone: 'text-ink-2' },
  warn: { Icon: TriangleAlertIcon, tone: 'text-stop' },
};

function OsoToast({
  t,
  kind,
  title,
  description,
  action,
}: {
  t: HotToast;
  kind: ToastKind;
  title: ReactNode;
  description?: ReactNode;
  action?: ToastOptions['action'];
}) {
  const { Icon, tone } = ICONS[kind];
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      data-slot="toast"
      data-kind={kind}
      className={cn(
        'bg-panel text-ink shadow-pop rounded-control pointer-events-auto flex w-[min(92vw,var(--column))] items-start gap-3 p-3.5 pr-2',
        t.visible
          ? 'animate-in fade-in-0 slide-in-from-bottom-2 duration-200'
          : 'animate-out fade-out-0 duration-150',
      )}
    >
      <Icon className={cn('mt-0.5 size-5 shrink-0', tone)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold leading-snug">{title}</p>
        {description && <p className="text-ink-2 mt-0.5 text-[14px] leading-snug">{description}</p>}
        {action && (
          <button
            type="button"
            onClick={() => {
              action.onClick();
              hot.dismiss(t.id);
            }}
            className="text-ink -mb-2 mt-1 inline-flex min-h-11 items-center text-[15px] font-semibold underline underline-offset-4"
          >
            {action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => hot.dismiss(t.id)}
        className="text-ink-3 active:bg-panel-2 -m-1 grid size-11 shrink-0 place-items-center rounded-full transition-colors"
      >
        <XIcon className="size-[18px]" strokeWidth={2} />
      </button>
    </div>
  );
}

function show(kind: ToastKind, title: ReactNode, opts: ToastOptions = {}): string {
  return hot.custom(
    (t) => (
      <OsoToast
        t={t}
        kind={kind}
        title={title}
        description={opts.description}
        action={opts.action}
      />
    ),
    { id: opts.id, duration: opts.duration ?? 4500 },
  );
}

export const toast = {
  success: (title: ReactNode, opts?: ToastOptions) => show('success', title, opts),
  error: (title: ReactNode, opts?: ToastOptions) => show('error', title, opts),
  info: (title: ReactNode, opts?: ToastOptions) => show('info', title, opts),
  warn: (title: ReactNode, opts?: ToastOptions) => show('warn', title, opts),
  dismiss: (id?: string) => hot.dismiss(id),
};

/**
 * Mount once, in the root layout.
 *
 * Bottom-centre on every width — a rider's eye is already at the bottom of the
 * screen, where the action button and the nav are. The offset clears the 64px
 * nav and the home indicator; there is no desktop variant because there is no
 * desktop rider.
 */
export function OsoToaster() {
  return (
    <HotToaster
      position="bottom-center"
      gutter={8}
      containerStyle={{
        bottom: 'calc(var(--nav-height) + 16px + env(safe-area-inset-bottom, 0px))',
        left: 12,
        right: 12,
      }}
      toastOptions={{ duration: 4500 }}
    />
  );
}
