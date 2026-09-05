import { AdminHeader } from '@/components/admin-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { createServerClient } from '@errand/api-client/server';
import { formatNaira, formatRelativeTime } from '@/lib/format';

interface OrderRow {
  id: string;
  ref: string;
  type: string;
  status: string;
  total_kobo: number;
  placed_at: string;
  customer_id: string;
  vendor_id: string | null;
  runner_id: string | null;
}

const ACTIVE_STATUSES = new Set([
  'created', 'vendor_pending', 'vendor_accepted', 'preparing',
  'ready_for_pickup', 'runner_offered', 'runner_accepted', 'picked_up', 'en_route',
]);

async function loadOrders(): Promise<{ orders: OrderRow[]; missingSchema: boolean }> {
  try {
    const sb = await createServerClient();
    const { data } = await sb
      .from('orders' as never)
      .select('id, ref, type, status, total_kobo, placed_at, customer_id, vendor_id, runner_id')
      .order('placed_at', { ascending: false })
      .limit(50);
    return { orders: (data as unknown as OrderRow[]) ?? [], missingSchema: false };
  } catch {
    return { orders: [], missingSchema: true };
  }
}

const statusVariant = (
  s: string,
): 'default' | 'secondary' | 'destructive' | 'outline' => {
  if (ACTIVE_STATUSES.has(s)) return 'default';
  if (s === 'delivered') return 'secondary';
  return 'outline';
};

export default async function OrdersPage() {
  const { orders, missingSchema } = await loadOrders();
  const active = orders.filter((o) => ACTIVE_STATUSES.has(o.status));

  return (
    <>
      <AdminHeader crumbs={[{ label: 'Overview' }, { label: 'Live orders' }]} />

      <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        {missingSchema && (
          <Card className="border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/20">
            <CardHeader>
              <CardTitle className="text-amber-900 dark:text-amber-100">
                Orders table not deployed
              </CardTitle>
            </CardHeader>
          </Card>
        )}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">Active</CardTitle>
              <p className="text-2xl font-semibold tabular-nums">{active.length}</p>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">Delivered</CardTitle>
              <p className="text-2xl font-semibold tabular-nums">
                {orders.filter((o) => o.status === 'delivered').length}
              </p>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">Cancelled</CardTitle>
              <p className="text-2xl font-semibold tabular-nums">
                {orders.filter((o) => o.status.startsWith('cancelled')).length}
              </p>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground">Diaspora</CardTitle>
              <p className="text-2xl font-semibold tabular-nums">
                {orders.filter((o) => o.type === 'diaspora').length}
              </p>
            </CardHeader>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Recent orders</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {orders.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                No orders yet.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ref</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Placed</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders.map((o) => (
                    <TableRow key={o.id}>
                      <TableCell className="font-mono text-xs">{o.ref}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="capitalize">
                          {o.type.replace('_', ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusVariant(o.status)} className="capitalize">
                          {o.status.replace(/_/g, ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatNaira(o.total_kobo)}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {formatRelativeTime(o.placed_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
