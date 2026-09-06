import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import { BikeIcon, BookOpenIcon, RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/admin/copy-button';
import { DataTableSkeleton } from '@/components/admin/data-table';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { EmptyState } from '@/components/admin/empty-state';
import { ErrorState } from '@/components/admin/error-state';
import { JsonViewer } from '@/components/admin/json-viewer';
import { MarkdownPreview } from '@/components/admin/markdown-preview';
import { Money } from '@/components/admin/money';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { STATUS_MAPS, statusOptions, type StatusKind } from '@/lib/status';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { KitConfirmDialogs, KitResponsiveDialog, KitToasts } from './_components/kit-dialogs';
import { KitLabel, KitSection } from './_components/kit-section';
import { KitTable } from './_components/kit-table';
import { DEMO_FACETS, DEMO_SORTABLE, queryDemoOrders } from './_lib/demo-data';

export const metadata: Metadata = { title: 'Kit' };

const SAMPLE_PAYLOAD = {
  order_id: '00000000-0000-4000-8000-000000000012',
  ref: 'Q7M2KD',
  channel: 'push',
  template_key: 'order.en_route',
  recipient: { user_id: 'a1b2c3', phone: '+2348035550192', locale: 'ig' },
  items: [
    { name: 'Jollof rice (large)', qty: 2, unit_price_kobo: 250000 },
    { name: 'Chapman', qty: 1, unit_price_kobo: 80000 },
  ],
  delivered: false,
  note: null,
};

const SETTING_BEFORE = {
  commission: { default_pct: 12, food_pct: 12 },
  dispatch: { radius_km: 3, offer_timeout_s: 45, max_attempts: 3 },
  referral: { reward_kobo: 50000 },
};
const SETTING_AFTER = {
  commission: { default_pct: 12, food_pct: 10 },
  dispatch: { radius_km: 5, offer_timeout_s: 45 },
  referral: { reward_kobo: 50000, cap_per_month: 5 },
};

const SAMPLE_MD = `# Market day change
Afor market moves to **Thursday** this week because of the festival.

## What runners should do
- Be online from 07:00
- Expect more grocery errands than food
1. Confirm pickup at the vendor
2. Call the customer on arrival

Full notice: [Village council](https://example.com/notice) <script>alert(1)</script>`;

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
        id="primitives"
        title="Money · RelativeTime · CopyButton · UserChip · DetailList"
        description="Click any row in the table above to see them together in a row-detail Sheet."
      >
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
          <span className="flex items-center gap-2">
            <KitLabel>money</KitLabel>
            <Money kobo={435000} />
            <Money kobo={435000} tone="credit" />
            <Money kobo={-250000} tone="auto" />
            <Money kobo={1250000} mono />
            <Money kobo={null} />
          </span>
          <span className="flex items-center gap-2">
            <KitLabel>relative time</KitLabel>
            <RelativeTime value={new Date(Date.now() - 6 * 60_000).toISOString()} />
            <RelativeTime value={new Date(Date.now() - 3 * 86_400_000).toISOString()} />
            <RelativeTime value={null} />
          </span>
          <span className="flex items-center gap-2">
            <KitLabel>copy</KitLabel>
            <span className="font-mono text-xs">00000000-0000-4000-8000-000000000012</span>
            <CopyButton
              value="00000000-0000-4000-8000-000000000012"
              label="Copy order ID"
              toastLabel="Order ID"
            />
            <CopyButton value="+2348035550192" variant="outline" size="icon-sm">
              Copy phone
            </CopyButton>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <UserChip
            name="Ngozi Okafor"
            phone="+234 803 555 0192"
            href={'/customers/a1b2c3' as Route}
          />
          <UserChip name="Emeka Obi" email="emeka@errand.test" size="sm" />
          <UserChip name="Chidinma Uche" secondary="Runner · 4.8★" />
          <UserChip name={null} />
        </div>
        <DetailList columns={3}>
          <DetailItem label="Customer">
            <UserChip name="Ngozi Okafor" phone="+234 803 555 0192" size="sm" />
          </DetailItem>
          <DetailItem label="Total" hint="incl. ₦500 delivery">
            <Money kobo={435000} />
          </DetailItem>
          <DetailItem label="Placed">
            <RelativeTime value={new Date(Date.now() - 24 * 60_000).toISOString()} />
          </DetailItem>
          <DetailItem label="Drop-off address" span>
            Opposite St. Mary&apos;s, Umuofor — ask for Mama Nkechi
          </DetailItem>
        </DetailList>
      </KitSection>

      <KitSection
        id="json"
        title="JsonViewer"
        description="Tree for jsonb payloads (settings values, notification payloads); before/after diff for audit_log rows."
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col gap-2">
            <KitLabel>{'<JsonViewer value={payload} />'}</KitLabel>
            <JsonViewer value={SAMPLE_PAYLOAD} />
          </div>
          <div className="flex flex-col gap-2">
            <KitLabel>{'<JsonViewer before={…} after={…} />'}</KitLabel>
            <JsonViewer before={SETTING_BEFORE} after={SETTING_AFTER} />
          </div>
        </div>
      </KitSection>

      <KitSection
        id="markdown"
        title="MarkdownPreview"
        description="Safe subset for announcements — headings, bold, links, lists. Raw HTML stays literal text."
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <pre className="bg-muted/50 overflow-auto whitespace-pre-wrap rounded-lg border p-3 font-mono text-xs">
            {SAMPLE_MD}
          </pre>
          <div className="rounded-lg border p-4">
            <MarkdownPreview body={SAMPLE_MD} />
          </div>
        </div>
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
