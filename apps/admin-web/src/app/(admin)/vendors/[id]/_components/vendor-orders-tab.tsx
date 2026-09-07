import Link from 'next/link';
import type { Route } from 'next';
import { ArrowRightIcon, ClipboardListIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EmptyState } from '@/components/admin/empty-state';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import type { VendorOrderRow } from '../_lib/queries';

export function VendorOrdersTab({
  vendorId,
  orders,
}: {
  vendorId: string;
  orders: VendorOrderRow[];
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-muted-foreground text-sm">Most recent 30 orders.</p>
        <Button variant="outline" size="sm" asChild>
          <Link href={`/orders-all?vendor=${vendorId}` as Route}>
            View all orders
            <ArrowRightIcon />
          </Link>
        </Button>
      </div>

      {orders.length === 0 ? (
        <EmptyState
          icon={ClipboardListIcon}
          title="No orders yet"
          description="Orders for this vendor appear here."
        />
      ) : (
        <div className="bg-card overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="bg-muted/40">Ref</TableHead>
                <TableHead className="bg-muted/40">Status</TableHead>
                <TableHead className="bg-muted/40">Customer</TableHead>
                <TableHead className="bg-muted/40">Runner</TableHead>
                <TableHead className="bg-muted/40 text-right">Total</TableHead>
                <TableHead className="bg-muted/40 text-right">Placed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>
                    <Link
                      href={`/orders/${o.id}` as Route}
                      className="font-mono text-xs hover:underline"
                    >
                      #{o.ref}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <StatusBadge kind="order" value={o.status} />
                  </TableCell>
                  <TableCell>
                    <UserChip name={o.customer_name} phone={o.customer_phone} size="sm" />
                  </TableCell>
                  <TableCell>
                    {o.runner_name ? (
                      <UserChip name={o.runner_name} phone={o.runner_phone} size="sm" />
                    ) : (
                      <span className="text-muted-foreground text-xs">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Money kobo={o.total_kobo} mono />
                  </TableCell>
                  <TableCell className="text-muted-foreground text-right text-xs">
                    <RelativeTime value={o.placed_at} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
