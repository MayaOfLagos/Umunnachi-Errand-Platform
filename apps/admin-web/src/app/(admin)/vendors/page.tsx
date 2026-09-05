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

interface VendorRow {
  id: string;
  name: string;
  category: string;
  status: string;
  rating_avg: number;
  ratings_count: number;
  commission_pct: number;
}

async function loadVendors(): Promise<{ vendors: VendorRow[]; missingSchema: boolean }> {
  try {
    const sb = await createServerClient();
    const { data } = await sb
      .from('vendors' as never)
      .select('id, name, category, status, rating_avg, ratings_count, commission_pct')
      .order('created_at', { ascending: false })
      .limit(100);
    return { vendors: (data as unknown as VendorRow[]) ?? [], missingSchema: false };
  } catch {
    return { vendors: [], missingSchema: true };
  }
}

const statusVariant = (
  s: string,
): 'default' | 'secondary' | 'destructive' | 'outline' => {
  if (s === 'open') return 'default';
  if (s === 'pending_review') return 'outline';
  if (s === 'suspended') return 'destructive';
  return 'secondary';
};

export default async function VendorsPage() {
  const { vendors, missingSchema } = await loadVendors();

  return (
    <>
      <AdminHeader crumbs={[{ label: 'Commerce' }, { label: 'Vendors' }]} />

      <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        {missingSchema && (
          <Card className="border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/20">
            <CardHeader>
              <CardTitle className="text-amber-900 dark:text-amber-100">
                Vendors table not deployed
              </CardTitle>
            </CardHeader>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>All vendors</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {vendors.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                No vendors yet. Onboard one via SQL or the vendor PWA.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Rating</TableHead>
                    <TableHead className="text-right">Commission</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {vendors.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="font-medium">{v.name}</TableCell>
                      <TableCell className="capitalize text-muted-foreground">
                        {v.category}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusVariant(v.status)} className="capitalize">
                          {v.status.replace('_', ' ')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {v.rating_avg?.toFixed(1) ?? '—'} ({v.ratings_count})
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {v.commission_pct}%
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
