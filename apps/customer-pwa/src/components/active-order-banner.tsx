import Link from 'next/link';
import type { Route } from 'next';
import { ChevronRight, Bike } from 'lucide-react';
import { activeOrder } from '@/data/orders';
import { formatEta } from '@/lib/format';

export function ActiveOrderBanner() {
  if (!activeOrder) return null;

  return (
    <Link
      href={`/orders/${activeOrder.id}` as Route}
      className="group block overflow-hidden rounded-xl2 bg-gradient-to-br from-ink to-ink-soft p-4 text-white shadow-float md:p-5"
    >
      <div className="flex items-center gap-4">
        <div className="relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/10 backdrop-blur">
          <Bike className="h-6 w-6 text-orange-400" />
          <span className="absolute -right-0.5 -top-0.5 h-3 w-3 animate-pulse-soft rounded-full bg-emerald-400 ring-2 ring-ink" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-orange-300">
            Order in progress
          </p>
          <p className="mt-0.5 truncate text-sm font-bold">
            {activeOrder.vendorName ?? 'Custom errand'} · #{activeOrder.ref}
          </p>
          <p className="mt-1 text-xs text-white/70">
            Arriving in {formatEta(activeOrder.etaMinutes ?? 10)} ·{' '}
            {activeOrder.runner?.name}
          </p>
        </div>
        <span className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white transition group-hover:bg-white/20">
          <ChevronRight className="h-4 w-4" />
        </span>
      </div>
    </Link>
  );
}
