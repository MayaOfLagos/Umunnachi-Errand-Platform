'use client';

/**
 * Toasts — `react-hot-toast` (never sonner), in the customer palette.
 *
 *   import { toast, Toaster } from '@/components/ui/toast';
 *   toast.success('Address saved');
 *   toast.error('Could not save that', { description: result.error });
 *
 * `<Toaster />` is mounted once in the customer layout, bottom-centre and
 * **above the bottom nav** — a toast that lands under the nav is a toast nobody
 * reads. It is the reason this app has no `window.alert` anywhere: a browser
 * dialog blocks the page, cannot be styled, and on a phone looks like the site
 * has been hijacked.
 */
import type { ComponentType, ReactNode } from 'react';
import hot, { Toaster as HotToaster, type Toast as HotToast } from 'react-hot-toast';
import { Check, Info, TriangleAlert, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastOptions {
  description?: ReactNode;
  duration?: number;
  id?: string;
}

const ICONS: Record<ToastKind, { Icon: ComponentType<{ className?: string }>; tone: string }> = {
  success: { Icon: Check, tone: 'bg-emerald-500 text-white' },
  error: { Icon: TriangleAlert, tone: 'bg-red-500 text-white' },
  info: { Icon: Info, tone: 'bg-orange-500 text-white' },
};

function ErrandToast({
  t,
  kind,
  title,
  description,
}: {
  t: HotToast;
  kind: ToastKind;
  title: ReactNode;
  description?: ReactNode;
}) {
  const { Icon, tone } = ICONS[kind];
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={cn(
        'rounded-xl2 shadow-float pointer-events-auto flex w-[min(92vw,26rem)] items-start gap-3 bg-white p-3.5 pr-2',
        t.visible ? 'animate-slide-up' : 'animate-fade-in opacity-0',
      )}
    >
      <span className={cn('mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full', tone)}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="font-display text-ink text-sm font-bold">{title}</p>
        {description && <p className="text-ink-muted mt-0.5 text-xs">{description}</p>}
      </div>
      <button
        type="button"
        onClick={() => hot.dismiss(t.id)}
        aria-label="Dismiss"
        className="text-ink-faint hover:bg-cream-100 hover:text-ink grid h-8 w-8 shrink-0 place-items-center rounded-full transition"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function show(kind: ToastKind, title: ReactNode, options: ToastOptions = {}) {
  return hot.custom(
    (t) => <ErrandToast t={t} kind={kind} title={title} description={options.description} />,
    { duration: options.duration ?? 4000, id: options.id },
  );
}

export const toast = {
  success: (title: ReactNode, options?: ToastOptions) => show('success', title, options),
  error: (title: ReactNode, options?: ToastOptions) => show('error', title, options),
  info: (title: ReactNode, options?: ToastOptions) => show('info', title, options),
  dismiss: hot.dismiss,
};

export function Toaster() {
  return (
    <HotToaster
      position="bottom-center"
      // Clear of the bottom nav (h-16) plus the safe area, so a toast is never
      // half under it on a phone with a home indicator.
      containerStyle={{ bottom: 'calc(5.5rem + env(safe-area-inset-bottom))', zIndex: 60 }}
      gutter={10}
    />
  );
}
