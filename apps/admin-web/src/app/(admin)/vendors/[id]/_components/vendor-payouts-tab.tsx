import { WalletIcon } from 'lucide-react';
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
import type { VendorPayoutRow } from '../_lib/queries';

export function VendorPayoutsTab({ payouts }: { payouts: VendorPayoutRow[] }) {
  if (payouts.length === 0) {
    return (
      <EmptyState
        icon={WalletIcon}
        title="No payouts yet"
        description="Withdrawals requested by this vendor's owner appear here."
      />
    );
  }

  return (
    <div className="bg-card overflow-hidden rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="bg-muted/40">Status</TableHead>
            <TableHead className="bg-muted/40 text-right">Amount</TableHead>
            <TableHead className="bg-muted/40">Destination</TableHead>
            <TableHead className="bg-muted/40">Requested</TableHead>
            <TableHead className="bg-muted/40">Paid</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {payouts.map((p) => (
            <TableRow key={p.id}>
              <TableCell>
                <StatusBadge kind="payout" value={p.status} />
                {p.failure_reason && (
                  <div className="text-destructive mt-1 text-xs">{p.failure_reason}</div>
                )}
              </TableCell>
              <TableCell className="text-right">
                <Money kobo={p.amount_kobo} mono />
              </TableCell>
              <TableCell className="text-xs">
                <div>{p.destination_bank ?? '—'}</div>
                <div className="text-muted-foreground">{p.destination_account_masked ?? '—'}</div>
              </TableCell>
              <TableCell className="text-muted-foreground text-xs">
                <RelativeTime value={p.requested_at} />
              </TableCell>
              <TableCell className="text-muted-foreground text-xs">
                <RelativeTime value={p.paid_at} fallback="Not yet" />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
