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

interface RunnerRow {
  user_id: string;
  vehicle_type: string;
  plate_number: string | null;
  rating_avg: number;
  ratings_count: number;
  trips_count: number;
  verified_at: string | null;
  profiles?: { display_name: string | null; phone: string | null };
}

async function loadRunners(): Promise<{ runners: RunnerRow[]; missingSchema: boolean }> {
  try {
    const sb = await createServerClient();
    const { data } = await sb
      .from('runners' as never)
      .select(
        'user_id, vehicle_type, plate_number, rating_avg, ratings_count, trips_count, verified_at, profiles:profiles(display_name, phone)',
      )
      .order('trips_count', { ascending: false })
      .limit(100);
    return { runners: (data as unknown as RunnerRow[]) ?? [], missingSchema: false };
  } catch {
    return { runners: [], missingSchema: true };
  }
}

export default async function RunnersPage() {
  const { runners, missingSchema } = await loadRunners();

  return (
    <>
      <AdminHeader crumbs={[{ label: 'Fulfillment' }, { label: 'Runners' }]} />

      <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        {missingSchema && (
          <Card className="border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/20">
            <CardHeader>
              <CardTitle className="text-amber-900 dark:text-amber-100">
                Runners table not deployed
              </CardTitle>
            </CardHeader>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>All runners</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {runners.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">
                No runners onboarded yet.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Vehicle</TableHead>
                    <TableHead>Plate</TableHead>
                    <TableHead className="text-right">Trips</TableHead>
                    <TableHead className="text-right">Rating</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {runners.map((r) => (
                    <TableRow key={r.user_id}>
                      <TableCell>
                        <div className="font-medium">
                          {r.profiles?.display_name ?? '—'}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {r.profiles?.phone ?? ''}
                        </div>
                      </TableCell>
                      <TableCell className="capitalize text-muted-foreground">
                        {r.vehicle_type}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {r.plate_number ?? '—'}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {r.trips_count}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {r.rating_avg?.toFixed(1) ?? '—'} ({r.ratings_count})
                      </TableCell>
                      <TableCell>
                        {r.verified_at ? (
                          <Badge variant="default">Verified</Badge>
                        ) : (
                          <Badge variant="outline">Pending</Badge>
                        )}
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
