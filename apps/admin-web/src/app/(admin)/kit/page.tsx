import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import { BikeIcon, BookOpenIcon, RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTableSkeleton } from '@/components/admin/data-table';
import { EmptyState } from '@/components/admin/empty-state';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { StatusBadge } from '@/components/admin/status-badge';
import { STATUS_MAPS, statusOptions, type StatusKind } from '@/lib/status';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { KitConfirmDialogs, KitResponsiveDialog, KitToasts } from './_components/kit-dialogs';
import { KitLabel, KitSection } from './_components/kit-section';
import { KitTable } from './_components/kit-table';
import { DEMO_FACETS, DEMO_SORTABLE, queryDemoOrders } from './_lib/demo-data';

export const metadata: Metadata = { title: 'Kit' };

const KINDS: { kind: StatusKind; title: string }[] = [
  { kind: 'order', title: 'order' },
  { kind: 'orderType', title: 'orderType' },
  { kind: 'payment', title: 'payment' },
  { kind: 'payout', title: 'payout' },
  { kind: 'transaction', title: 'transaction' },
  { kind: 'transactionType', title: 'transactionType' },
  { kind: 'runner', title: 'runner' },
  { kind: 'vendor', title: 'vendor' },
  { kind: 'offer', title: 'offer' },
  { kind: 'referral', title: 'referral' },
  { kind: 'notification', title: 'notification' },
  { kind: 'channel', title: 'channel' },
  { kind: 'role', title: 'role' },
];

export default async function KitPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'placed_at',
    defaultDir: 'desc',
    sortable: DEMO_SORTABLE,
    facetKeys: DEMO_FACETS,
  });
  const { rows, total } = queryDemoOrders(params);

  return (
    <PageShell crumbs={[{ label: 'Overview' }, { label: 'Kit' }]}>
      <PageHeader
        title="Foundation kit"
        description="Every shared admin component with real props. Not in the sidebar; the README next to the components is the reference."
        badge={<StatusBadge tone="success">batch 1</StatusBadge>}
        meta={
          <>
            <span>{Object.keys(STATUS_MAPS).length} status vocabularies</span>
            <span>{total} demo orders in the table</span>
          </>
        }
        actions={
          <Button variant="outline" asChild>
            <Link href={'/kit' as Route}>
              <BookOpenIcon />
              Reset URL state
            </Link>
          </Button>
        }
      />

      <KitSection
        id="data-table"
        title="DataTable"
        description="Manual mode on TanStack Table v9: the URL is the state. Search, facets, sort and page all round-trip through the server — watch the address bar."
      >
        <KitTable
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
        />
      </KitSection>

      <KitSection
        id="dialogs"
        title="ConfirmDialog · ResponsiveDialog · toast"
        description="Every button runs the real kit.ping server action through adminAction (auth gate, zod, error mapping)."
      >
        <KitLabel>ConfirmDialog (AlertDialog)</KitLabel>
        <KitConfirmDialogs />
        <KitLabel>ResponsiveDialog with a Field form</KitLabel>
        <div>
          <KitResponsiveDialog />
        </div>
        <KitLabel>toast.add / toast.promise</KitLabel>
        <KitToasts />
      </KitSection>

      <KitSection
        id="status"
        title="StatusBadge"
        description="One map per enum in lib/status.ts; statusOptions(kind) feeds the faceted filters."
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {KINDS.map(({ kind, title }) => (
            <div key={kind} className="flex flex-col gap-2">
              <KitLabel>{title}</KitLabel>
              <div className="flex flex-wrap gap-1.5">
                {statusOptions(kind).map((o) => (
                  <StatusBadge key={o.value} kind={kind} value={o.value} />
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <KitLabel>with dot</KitLabel>
          <StatusBadge kind="runner" value="online" dot />
          <StatusBadge kind="runner" value="on_delivery" dot />
          <StatusBadge kind="order" value="disputed" dot />
          <StatusBadge kind="order" value="something_new" dot />
        </div>
      </KitSection>

      <KitSection
        id="states"
        title="EmptyState · ErrorState"
        description="Designed non-happy paths. Use bordered={false} inside cards and table cells."
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <EmptyState
            icon={BikeIcon}
            title="No runners online"
            description="Runners appear here as soon as they go online. Push a nudge if the evening rush is starting."
            action={<Button size="sm">Nudge runners</Button>}
          />
          <ErrorState
            title="Couldn't load runners"
            message="admin_runner_fleet: permission denied. Sign in again or ask the supervisor to check has_role."
            action={
              <Button size="sm" variant="outline">
                <RefreshCwIcon />
                Retry
              </Button>
            }
          />
        </div>
        <ErrorState
          variant="inline"
          title="Some dashboard queries failed"
          message="admin_revenue_last_7_days timed out — the charts below show yesterday's cache."
          action={
            <Button size="xs" variant="outline">
              Retry
            </Button>
          }
        />
        <EmptyState
          size="sm"
          title="No notes yet"
          description="Notes added from order actions show here."
        />
      </KitSection>

      <KitSection
        id="loading"
        title="DataTableSkeleton"
        description="Drop into loading.tsx with the page's column count."
      >
        <DataTableSkeleton columns={6} rows={4} />
      </KitSection>

      <KitSection
        id="page-header"
        title="PageHeader"
        description="Detail-page variant with back link, badge and meta. The page title above is the list variant."
      >
        <div className="rounded-lg border border-dashed p-4">
          <PageHeader
            backHref={'/orders' as Route}
            backLabel="Live orders"
            title="#Q7M2KD"
            badge={<StatusBadge kind="order" value="en_route" dot />}
            description="Custom errand · Umuofor → Afor market"
            meta={
              <>
                <span>Placed 24 min ago</span>
                <span>Ngozi Okafor</span>
                <span>Runner Emeka</span>
              </>
            }
            actions={
              <>
                <Button variant="outline" size="sm">
                  Add note
                </Button>
                <Button variant="destructive" size="sm">
                  Cancel order
                </Button>
              </>
            }
          />
        </div>
      </KitSection>
    </PageShell>
  );
}
