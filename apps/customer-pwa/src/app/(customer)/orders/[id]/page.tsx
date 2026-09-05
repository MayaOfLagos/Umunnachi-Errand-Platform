import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Route } from 'next';
import {
  Check,
  ChevronLeft,
  Locate,
  MessageCircle,
  Phone,
  Share2,
  Star,
} from 'lucide-react';
import { TrackingMap } from '@/components/tracking-map';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getOrder, type OrderStatus } from '@/data/orders';
import { formatEta, formatNaira, formatTime } from '@/lib/format';
import { cn } from '@/lib/cn';

const STATUS_STEPS: { key: OrderStatus; label: string; sub: string }[] = [
  { key: 'created', label: 'Order confirmed', sub: 'We received your order' },
  { key: 'vendor_accepted', label: 'Vendor accepted', sub: 'Kitchen is preparing your food' },
  { key: 'runner_accepted', label: 'Runner assigned', sub: 'Runner is heading to pickup' },
  { key: 'picked_up', label: 'Runner picked up', sub: 'On the way to you' },
  { key: 'en_route', label: 'On the way', sub: 'Almost there' },
  { key: 'delivered', label: 'Delivered', sub: 'Enjoy your meal!' },
];

function stageIndex(status: OrderStatus): number {
  const map: Record<OrderStatus, number> = {
    created: 0,
    vendor_accepted: 1,
    runner_accepted: 2,
    picked_up: 3,
    en_route: 4,
    delivered: 5,
    cancelled: -1,
  };
  return map[status];
}

export default async function TrackOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const order = getOrder(id);
  if (!order) notFound();

  const current = stageIndex(order.status);
  const isActive = current < 5;

  return (
    <div className="pb-16">
      {/* Map */}
      <div className="relative h-72 md:h-96">
        <TrackingMap />
        <div className="absolute left-5 right-5 top-4 flex items-center justify-between md:left-8 md:right-8 md:top-6">
          <Link
            href={('/orders' as Route)}
            className="grid h-11 w-11 place-items-center rounded-full bg-white text-ink shadow-float"
            aria-label="Back"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <div className="flex gap-2">
            <button
              aria-label="Recenter"
              className="grid h-11 w-11 place-items-center rounded-full bg-white text-emerald-700 shadow-float"
            >
              <Locate className="h-4 w-4" />
            </button>
            <button
              aria-label="Share tracking link"
              className="grid h-11 w-11 place-items-center rounded-full bg-white text-ink shadow-float"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="relative -mt-8 mx-auto max-w-3xl px-5 md:px-8">
        {/* ETA banner */}
        {isActive && (
          <div className="mb-4 rounded-xl2 bg-white p-4 shadow-float">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Arriving in
                </p>
                <p className="mt-0.5 font-display text-3xl font-bold text-ink">
                  {formatEta(order.etaMinutes ?? 10)}
                </p>
              </div>
              <Badge tone="orange">
                <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse-soft rounded-full bg-orange-500" />
                Live
              </Badge>
            </div>
          </div>
        )}

        {/* Runner card */}
        {order.runner && (
          <div className="rounded-xl2 bg-white p-4 shadow-soft md:p-5">
            <div className="flex items-center gap-4">
              <Avatar name={order.runner.name} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Your runner
                </p>
                <p className="font-display text-base font-bold text-ink">
                  {order.runner.name}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  🏍️ {order.runner.plate} · ⭐ {order.runner.rating} · {order.runner.trips} trips
                </p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <a href={`tel:${order.runner.phone}`}>
                <Button variant="secondary" leftIcon={<Phone className="h-4 w-4" />} className="w-full">
                  Call
                </Button>
              </a>
              <Button variant="outline" leftIcon={<MessageCircle className="h-4 w-4" />}>
                Chat
              </Button>
            </div>
            {order.pickupCode && (
              <div className="mt-4 flex items-center justify-between rounded-xl bg-cream-100 p-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Pickup code
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Runner will confirm this with the vendor
                  </p>
                </div>
                <span className="font-display text-2xl font-bold tracking-widest text-ink">
                  {order.pickupCode}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Timeline */}
        <div className="mt-4 rounded-xl2 bg-white p-5 shadow-soft">
          <h2 className="mb-4 font-display text-base font-bold text-ink">Delivery timeline</h2>
          <ol className="relative">
            {STATUS_STEPS.map((step, i) => {
              const done = i < current || order.status === 'delivered';
              const active = i === current;
              const upcoming = i > current;
              return (
                <li key={step.key} className="flex gap-3 pb-4 last:pb-0">
                  <div className="flex flex-col items-center">
                    <span
                      className={cn(
                        'grid h-7 w-7 place-items-center rounded-full ring-4 ring-white',
                        done && 'bg-emerald-500 text-white',
                        active && 'bg-orange-500 text-white',
                        upcoming && 'bg-cream-200 text-ink-faint',
                      )}
                    >
                      {done ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <span className="h-2 w-2 rounded-full bg-current" />
                      )}
                    </span>
                    {i < STATUS_STEPS.length - 1 && (
                      <span
                        className={cn(
                          'mt-1 w-0.5 flex-1',
                          done ? 'bg-emerald-500' : 'bg-cream-200',
                        )}
                        style={{ minHeight: '32px' }}
                      />
                    )}
                  </div>
                  <div className="flex-1 pt-0.5">
                    <p
                      className={cn(
                        'text-sm font-semibold',
                        upcoming ? 'text-ink-faint' : 'text-ink',
                      )}
                    >
                      {step.label}
                    </p>
                    <p
                      className={cn(
                        'text-xs',
                        upcoming ? 'text-ink-faint' : 'text-ink-muted',
                      )}
                    >
                      {step.sub}
                    </p>
                    {active && order.etaMinutes && (
                      <p className="mt-1 text-xs font-semibold text-orange-500">
                        Arriving in {formatEta(order.etaMinutes)}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Order details */}
        <div className="mt-4 rounded-xl2 bg-white p-5 shadow-soft">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-ink">
              Order #{order.ref}
            </h2>
            <span className="text-xs text-ink-muted">
              Placed {formatTime(order.placedAt)}
            </span>
          </div>
          <div className="space-y-2">
            {order.items.map((it) => (
              <div key={it.name} className="flex items-center justify-between text-sm">
                <span className="text-ink">
                  <span className="mr-1 text-base">{it.emoji}</span>
                  {it.qty} × {it.name}
                </span>
                <span className="font-semibold text-ink">
                  {formatNaira(it.unitPriceKobo * it.qty)}
                </span>
              </div>
            ))}
          </div>
          <div className="my-3 h-px bg-ink/5" />
          <div className="space-y-1 text-sm">
            <div className="flex justify-between text-ink-muted">
              <span>Subtotal</span>
              <span>{formatNaira(order.subtotalKobo)}</span>
            </div>
            <div className="flex justify-between text-ink-muted">
              <span>Delivery</span>
              <span>{formatNaira(order.deliveryFeeKobo)}</span>
            </div>
            <div className="flex justify-between text-ink-muted">
              <span>Service fee</span>
              <span>{formatNaira(order.serviceFeeKobo)}</span>
            </div>
            <div className="mt-2 flex justify-between border-t border-ink/5 pt-2 font-display font-bold text-ink">
              <span>Total</span>
              <span>{formatNaira(order.totalKobo)}</span>
            </div>
          </div>
        </div>

        {order.status === 'delivered' && (
          <div className="mt-4 rounded-xl2 bg-gradient-to-br from-orange-500 to-orange-600 p-5 text-white shadow-glow">
            <p className="text-xs font-semibold uppercase tracking-wide text-orange-100">
              How was your experience?
            </p>
            <p className="mt-1 font-display text-lg font-bold">Rate {order.runner?.name ?? 'your runner'}</p>
            <div className="mt-3 flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  className="rounded-full bg-white/15 p-2 backdrop-blur transition hover:bg-white/25"
                  aria-label={`Rate ${n} stars`}
                >
                  <Star className="h-5 w-5 fill-white" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
