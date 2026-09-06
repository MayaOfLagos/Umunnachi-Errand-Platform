# Admin foundation kit

Shared pieces every admin page is built from. Owner: Amara. Live demo with real props at `/kit` (not in the sidebar). Request changes in `docs/agents/06-REQUESTS.md`; do not fork a component into your route folder.

Everything here is shadcn primitives composed, theme tokens only, light + dark. Server-safe components have no `'use client'` and can be rendered from `page.tsx`; the rest are client components you place inside your `_components/*.tsx`.

## Contents

| Piece                                                                     | File                                   | Client? |
| ------------------------------------------------------------------------- | -------------------------------------- | ------- |
| `adminAction`, `ActionResult`, `ActionError`, `unwrap`                    | `src/lib/actions.ts`                   | server  |
| `invokeEdgeFunction`, `isEdgeConfigured`, `EdgeFunctionError`             | `src/lib/edge.ts`                      | server  |
| `parseTableSearchParams`, `toRange`, `buildHref`, `visibleRange`, …       | `src/lib/table-search-params.ts`       | both    |
| `statusMeta`, `statusOptions`, `ORDER_STATUS` … `STATUS_MAPS`, `humanize` | `src/lib/status.ts`                    | both    |
| `useTableSearchParams`                                                    | `src/hooks/use-table-search-params.ts` | client  |
| `useMediaQuery`, `useIsDesktop`                                           | `src/hooks/use-media-query.ts`         | client  |
| `PageShell`                                                               | `page-shell.tsx`                       | server  |
| `PageHeader`                                                              | `page-header.tsx`                      | server  |
| `StatusBadge`                                                             | `status-badge.tsx`                     | server  |
| `EmptyState`                                                              | `empty-state.tsx`                      | server  |
| `ErrorState`                                                              | `error-state.tsx`                      | server  |
| `DataTable` family                                                        | `data-table/*` (barrel `index.ts`)     | client  |
| `DataTableSkeleton`                                                       | `data-table/data-table-skeleton.tsx`   | server  |
| `ConfirmDialog`                                                           | `confirm-dialog.tsx`                   | client  |
| `ResponsiveDialog` family                                                 | `responsive-dialog.tsx`                | client  |

---

## The action pattern

Every write goes through `adminAction`. It validates, gates on `has_role(uid, 'admin')`, runs your handler against the cookie-bound client (RLS as the admin), audits non-RPC writes, revalidates, and returns a discriminated result instead of throwing into React.

```ts
// src/app/(admin)/vendors/_lib/actions.ts
'use server';
import { z } from 'zod';
import { adminAction, unwrap } from '@/lib/actions';

const suspendSchema = z.object({ id: z.string().uuid(), reason: z.string().trim().min(3) });

export const suspendVendor = adminAction(
  'vendor.suspend',
  async (sb, input: z.infer<typeof suspendSchema>) =>
    unwrap(
      await sb.rpc('admin_set_vendor_status', {
        _vendor_id: input.id,
        _status: 'suspended',
        _reason: input.reason,
      }),
    ),
  { schema: suspendSchema, revalidate: (i) => ['/vendors', `/vendors/${i.id}`] },
);
```

```ts
export type ActionResult<T> =
  { ok: true; data: T } | { ok: false; error: string; code: ActionErrorCode };
// codes: unauthenticated · forbidden · invalid_input · not_found · conflict · rpc_missing · rejected · unknown
```

- `sb` is `AdminClient` — a correctly typed `SupabaseClient<Database>`; `.rpc()` args and `.from().insert()` typecheck.
- RPCs write `audit_log` themselves. For a direct table write, pass `audit: { entityType, entityId, before?, after? }` and the wrapper inserts the row (`action = name`).
- Throw `new ActionError('Order is already delivered')` to return a verbatim message. Postgres `42501` → "You don't have permission…", `23505` → duplicate, `P0001` (`raise exception`) → passed through, `PGRST202` → "database function not deployed".
- `unwrap(await sb.rpc(...))` throws the PostgREST error so the wrapper can translate it.
- Exporting `const x = adminAction(...)` from a `'use server'` file is fine (it is an async function). If you prefer, wrap it: `export async function suspendVendor(input) { return run(input); }`.
- Client side: `const r = await suspendVendor(input); if (!r.ok) toast.add({ title: 'Failed', description: r.error, type: 'error' })` — or let `ConfirmDialog` do it.

`invokeEdgeFunction('dispatch-order', { order_id })` is the only sanctioned use of the service key. It throws `EdgeFunctionError` with `code: 'not_configured'` when the key is absent; render a "not configured" state, never fake success.

---

## The URL-state contract

`?page=2&size=50&sort=placed_at&dir=desc&q=eke&status=delivered,disputed&village=<id>`

- `page` 1-based (omitted when 1) · `size` ∈ 10/20/50 (default 20) · `sort` = a column id the server accepts · `dir` asc|desc · `q` free text · every other key is a facet, comma-joined.
- Server parses once; the DataTable writes through the router. Sort/filter/search/size changes reset `page` to 1.

```ts
// page.tsx
const params = parseTableSearchParams(await searchParams, {
  defaultSort: 'placed_at', defaultDir: 'desc',
  sortable: ['ref', 'placed_at', 'total_kobo'],
  facetKeys: ['status', 'type', 'village'],
});
const { rows, total } = await loadOrders(params);

// _lib/queries.ts
const { from, to } = toRange(params.page, params.size);
let query = sb.from('admin_orders').select('*', { count: 'exact' });
// `.or()` takes a filter *string*: strip the characters that would change its grammar first.
const q = params.q.replace(/[,().%]/g, ' ').trim();
if (q) query = query.or(`ref.ilike.%${q}%,customer_name.ilike.%${q}%`);
for (const s of facet(params, 'status')) … // or query.in('status', facet(params, 'status'))
query = query.order(params.sort ?? 'placed_at', { ascending: params.dir === 'asc' }).range(from, to);
```

Client helpers: `useTableSearchParams()` → `{ params, setParams(patch), clearFilters(), hrefFor(patch), isPending }`. `buildHref(pathname, current, patch)` works anywhere (server links too).

---

## DataTable

```tsx
// _components/columns.tsx  ('use client')
const col = createAdminColumnHelper<OrderRow>();
export const columns = col.columns([
  col.accessor('ref', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Ref" />,
    cell: ({ getValue }) => <span className="font-mono text-xs">#{getValue()}</span>,
    enableHiding: false,
  }),
  col.accessor('status', { header: 'Status', enableSorting: false, cell: ({ getValue }) => <StatusBadge kind="order" value={getValue()} /> }),
  col.accessor('total_kobo', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Total" />,
    cell: ({ getValue }) => formatNaira(getValue()),
    meta: { align: 'right', sortDescFirst: true },
  }),
  col.display({ id: 'actions', enableHiding: false, cell: ({ row }) => <OrderRowActions order={row.original} />, meta: { className: 'w-10' } }),
]);

// _components/orders-table.tsx  ('use client')
<DataTable columns={columns} data={rows} total={total} page={params.page} size={params.size} sort={params.sort} dir={params.dir} caption="Orders">
  <DataTableToolbar searchPlaceholder="Search ref, customer…" actions={<CsvExportButton … />}>
    <DataTableFacetedFilter paramKey="status" title="Status" options={statusOptions('order')} />
    <DataTableFacetedFilter paramKey="village" title="Village" options={villages} single />
  </DataTableToolbar>
</DataTable>
```

- Column `id`/`accessorKey` is what lands in `?sort=`. Keep it equal to the server column.
- `meta`: `{ label, className, headerClassName, align: 'left'|'center'|'right', sortDescFirst }`.
- Props: `isLoading` (skeleton rows), `emptyState`, `getRowId`, `onRowClick`, `rowClassName`, `defaultColumnVisibility`, `hidePagination`.
- `DataTableRowActions` is the `⋯` menu; children are `DropdownMenuItem`s. Open a `ConfirmDialog` from an item by controlling it (see below).
- `DataTableSkeleton columns={6}` in `loading.tsx`. `DataTablePagination` is rendered by `DataTable`; `DataTableViewOptions` by the toolbar.
- `useSearchParams` needs a Suspense boundary on statically rendered routes; pages that read `searchParams` are dynamic already.

---

## Dialogs

```tsx
// Row action → destructive confirm (controlled, dialog lives outside the menu)
const [confirm, setConfirm] = useState<'suspend' | null>(null);
<DataTableRowActions label={`Actions for ${vendor.name}`}>
  <DropdownMenuItem variant="destructive" onSelect={() => setConfirm('suspend')}>Suspend</DropdownMenuItem>
</DataTableRowActions>
<ConfirmDialog
  open={confirm === 'suspend'} onOpenChange={(o) => !o && setConfirm(null)}
  variant="destructive" title={`Suspend ${vendor.name}?`}
  description="The vendor disappears from customers until reinstated. Open orders continue."
  confirmLabel="Suspend vendor" requireReason typedConfirmation="SUSPEND"
  onConfirm={(reason) => suspendVendor({ id: vendor.id, reason: reason ?? '' })}
  successToast={{ title: 'Vendor suspended', description: `${vendor.name} is hidden from customers.` }}
/>
```

`ConfirmDialog` disables + spinners while pending, toasts the `ActionResult`, closes on success, stays open with the message on failure. Uncontrolled use: pass `trigger={<Button>…</Button>}`.

```tsx
<ResponsiveDialog open={open} onOpenChange={setOpen}>
  <ResponsiveDialogTrigger asChild>
    <Button>New vendor</Button>
  </ResponsiveDialogTrigger>
  <ResponsiveDialogContent>
    <ResponsiveDialogHeader>
      <ResponsiveDialogTitle>New vendor</ResponsiveDialogTitle>
      <ResponsiveDialogDescription>…</ResponsiveDialogDescription>
    </ResponsiveDialogHeader>
    <ResponsiveDialogBody>
      <form id="vendor-form">…Field-based form…</form>
    </ResponsiveDialogBody>
    <ResponsiveDialogFooter>
      <ResponsiveDialogClose asChild>
        <Button variant="outline">Cancel</Button>
      </ResponsiveDialogClose>
      <Button type="submit" form="vendor-form">
        Create
      </Button>
    </ResponsiveDialogFooter>
  </ResponsiveDialogContent>
</ResponsiveDialog>
```

Dialog at `md+`, bottom Drawer below. Always include a Title.

---

## Page frame, header, states, badges

```tsx
<PageShell crumbs={[{ label: 'Commerce' }, { label: 'Vendors' }]}>
  <PageHeader title="Vendors" description="12 vendors across 4 markets" actions={<NewVendorButton />} />
  …
</PageShell>

<PageHeader backHref="/orders" backLabel="Orders" title="#A1B2C3" badge={<StatusBadge kind="order" value={o.status} dot />} meta={<><span>Placed 24 min ago</span><span>{o.customer_name}</span></>} actions={…} />

<EmptyState icon={BikeIcon} title="No runners online" description="…" action={<Button>Nudge runners</Button>} />
<ErrorState variant="inline" message={error} action={<Button size="xs" variant="outline">Retry</Button>} />

<StatusBadge kind="payout" value={row.status} />      // kinds: order orderType payment payout transaction transactionType runner vendor role offer referral notification channel
<StatusBadge tone="warning">Needs review</StatusBadge>  // tones: default secondary destructive outline success warning
```

`lib/status.ts` is keyed by the generated enums, so a new enum value fails the typecheck until it has a label. `statusOptions('order')` feeds `DataTableFacetedFilter`; `ACTIVE_ORDER_STATUSES`, `TERMINAL_ORDER_STATUSES`, `ATTENTION_ORDER_STATUSES` and `CREDIT_TRANSACTION_TYPES` are the shared groupings.

---

## Batch 2 — display primitives, export, dates, JSON

| Piece                                       | File                    | Client? |
| ------------------------------------------- | ----------------------- | ------- |
| `Money`                                     | `money.tsx`             | server  |
| `RelativeTime`, `formatDateTime`            | `relative-time.tsx`     | client  |
| `DetailList`, `DetailItem`                  | `detail-list.tsx`       | server  |
| `UserChip`                                  | `user-chip.tsx`         | client  |
| `CopyButton`                                | `copy-button.tsx`       | client  |
| `CsvExportButton` + `lib/csv.ts`            | `csv-export-button.tsx` | client  |
| `DateRangePicker` (alias `DateRangeFilter`) | `date-range-picker.tsx` | client  |
| `JsonViewer` = `JsonTree` / `JsonDiff`      | `json-viewer.tsx`       | client  |
| `MarkdownPreview`                           | `markdown-preview.tsx`  | server  |
| `icon.svg`, `manifest.ts`, `robots.ts`      | `src/app/`              | —       |

```tsx
<Money kobo={row.total_kobo} />                       // ₦4,350
<Money kobo={tx.amount_kobo} tone="auto" />           // +₦2,500 green / −₦2,500
<RelativeTime value={row.placed_at} />                // "6m ago", full Lagos time in a tooltip
<UserChip name={r.customer_name} phone={r.customer_phone} href={`/customers/${r.customer_id}` as Route} />
<CopyButton value={order.id} label="Copy order ID" toastLabel="Order ID" />

<DetailList columns={2}>
  <DetailItem label="Customer"><UserChip … /></DetailItem>
  <DetailItem label="Total" hint="incl. delivery"><Money kobo={o.total_kobo} /></DetailItem>
  <DetailItem label="Address" span>…</DetailItem>
</DetailList>

<JsonViewer value={row.payload} />                    // collapsible tree + copy
<JsonViewer before={row.before} after={row.after} />  // audit diff: added / removed / changed rows
<MarkdownPreview body={announcement.body_md} />
```

### DataTable row slots (R-6)

```tsx
<DataTable
  …
  rowActions={(o) => (
    <>
      <DropdownMenuItem onSelect={() => router.push(`/orders/${o.id}` as Route)}>View</DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onSelect={() => setCancelling(o)}>Cancel</DropdownMenuItem>
    </>
  )}
  rowActionsLabel={(o) => `Actions for order ${o.ref}`}
  renderRowDetail={(o, close) => (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent>…<DetailList>…</DetailList>…</SheetContent>
    </Sheet>
  )}
/>
<ConfirmDialog open={cancelling !== null} onOpenChange={(o) => !o && setCancelling(null)} … />
```

`rowActions` appends the `⋯` column for you (no display column needed). `renderRowDetail` makes rows clickable/keyboard-activatable and renders your Sheet with the picked row; keep one `ConfirmDialog` per table and have menu items pick the row.

### Dates and CSV

```tsx
<DataTableToolbar actions={<CsvExportButton rows={rows} columns={ORDER_CSV} filename="orders" />}>
  <DateRangePicker title="Placed" /> // ?from=2026-08-01&to=2026-08-31 (local dates), presets, Apply
</DataTableToolbar>;

// _lib/queries.ts
const from = facetOne(params, 'from');
const to = facetOne(params, 'to');
if (from) query = query.gte('placed_at', `${from}T00:00:00+01:00`);
if (to) query = query.lte('placed_at', `${to}T23:59:59.999+01:00`);

// lib/csv.ts
const ORDER_CSV: CsvColumn<OrderRow>[] = [
  { key: 'ref', header: 'Ref' },
  { key: 'total_kobo', header: 'Total (₦)', value: (r) => r.total_kobo / 100 },
];
```

`CsvExportButton` exports the rows you give it (the current page) or whatever `getRows` returns (a server action fetching everything that matches). RFC 4180 quoting, UTF-8 BOM so Excel shows ₦, and cells starting with `=`/`@` are neutralised.
