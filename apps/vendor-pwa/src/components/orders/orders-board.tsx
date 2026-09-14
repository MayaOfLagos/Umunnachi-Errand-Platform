'use client';

import * as React from 'react';
import { createBrowserClient } from '@errand/api-client/browser';
import { WifiIcon, WifiOffIcon, ClipboardListIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ahia/states';
import { toast } from '@/components/ahia/toast';
import { OrderCard } from '@/components/orders/order-card';
import { useVendorOrdersRealtime } from '@/components/orders/use-vendor-orders-realtime';
import type { QueueOrder } from '@/components/orders/types';
import { cn } from '@/lib/utils';

export interface OrdersBoardProps {
  vendorId: string;
  initialOrders: QueueOrder[];
}

type TabKey = 'waiting' | 'progress' | 'ready' | 'history';

const TAB_LABEL: Record<TabKey, string> = {
  waiting: 'Waiting',
  progress: 'In progress',
  ready: 'Ready',
  history: 'History',
};

function tabFor(stage: string | null): TabKey {
  switch (stage) {
    case 'new':
      return 'waiting';
    case 'preparing':
      return 'progress';
    case 'ready':
    case 'delivering':
      return 'ready';
    default:
      return 'history';
  }
}

const HISTORY_LIMIT = 60;

export function OrdersBoard({ vendorId, initialOrders }: OrdersBoardProps) {
  const [orders, setOrders] = React.useState<QueueOrder[]>(initialOrders);
  const [tab, setTab] = React.useState<TabKey>('waiting');
  const [justArrived, setJustArrived] = React.useState<Set<string>>(new Set());
  const sbRef = React.useRef<ReturnType<typeof createBrowserClient> | null>(null);
  if (!sbRef.current) sbRef.current = createBrowserClient();

  const refetch = React.useCallback(async () => {
    const sb = sbRef.current;
    if (!sb) return;
    const { data, error } = await sb
      .from('vendor_orders_queue')
      .select('*')
      .eq('vendor_id', vendorId)
      .order('placed_at', { ascending: false })
      .limit(200);
    if (error) return;
    setOrders(data ?? []);
  }, [vendorId]);

  const status = useVendorOrdersRealtime({
    vendorId,
    onChange: (payload) => {
      if (payload.eventType === 'INSERT') {
        const row = payload.new as { id?: string; status?: string; ref?: string };
        if (row.status === 'vendor_pending' && row.id) {
          setJustArrived((prev) => new Set(prev).add(row.id!));
          toast.info('New order', {
            description: row.ref ? `#${row.ref} just came in` : undefined,
          });
          window.setTimeout(() => {
            setJustArrived((prev) => {
              const next = new Set(prev);
              next.delete(row.id!);
              return next;
            });
          }, 6000);
        }
      }
      void refetch();
    },
  });

  const byTab = React.useMemo(() => {
    const groups: Record<TabKey, QueueOrder[]> = {
      waiting: [],
      progress: [],
      ready: [],
      history: [],
    };
    for (const o of orders) groups[tabFor(o.stage)].push(o);
    groups.history = groups.history.slice(0, HISTORY_LIMIT);
    return groups;
  }, [orders]);

  return (
    <div className="flex flex-col gap-4">
      <div className="text-meta flex items-center justify-end gap-1.5">
        {status === 'connected' ? (
          <>
            <WifiIcon className="text-good size-3.5" aria-hidden />
            Live
          </>
        ) : (
          <>
            <WifiOffIcon className="size-3.5" aria-hidden />
            {status === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
          </>
        )}
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
        <TabsList className="h-auto flex-wrap p-1">
          {(Object.keys(TAB_LABEL) as TabKey[]).map((key) => (
            <TabsTrigger key={key} value={key} className="gap-1.5">
              {TAB_LABEL[key]}
              {byTab[key].length > 0 && (
                <Badge
                  variant={
                    key === 'waiting' && byTab.waiting.length > 0 ? 'destructive' : 'secondary'
                  }
                  className="h-4.5 min-w-4.5 justify-center px-1 text-[10.5px] tabular-nums"
                >
                  {byTab[key].length}
                </Badge>
              )}
            </TabsTrigger>
          ))}
        </TabsList>

        {(Object.keys(TAB_LABEL) as TabKey[]).map((key) => (
          <TabsContent key={key} value={key} className="mt-4">
            {byTab[key].length === 0 ? (
              <EmptyState
                icon={ClipboardListIcon}
                title={emptyTitle(key)}
                description={emptyDescription(key)}
              />
            ) : (
              <div className={cn('grid gap-3', key === 'history' && 'opacity-95')}>
                {byTab[key].map((o) => (
                  <OrderCard
                    key={o.id}
                    order={o}
                    highlight={o.id ? justArrived.has(o.id) : false}
                    onChanged={refetch}
                  />
                ))}
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function emptyTitle(tab: TabKey): string {
  switch (tab) {
    case 'waiting':
      return 'No orders waiting';
    case 'progress':
      return 'Nothing in the kitchen';
    case 'ready':
      return 'Nothing ready';
    case 'history':
      return 'No past orders yet';
  }
}

function emptyDescription(tab: TabKey): string {
  switch (tab) {
    case 'waiting':
      return 'New orders land here the moment a customer places one.';
    case 'progress':
      return 'Accepted orders show up here while you prepare them.';
    case 'ready':
      return 'Orders you have marked ready show here until a runner delivers them.';
    case 'history':
      return 'Delivered and cancelled orders show up here.';
  }
}
