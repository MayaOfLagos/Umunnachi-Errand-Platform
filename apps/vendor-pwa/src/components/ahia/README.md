# Ahịa kit — the vendor app's shared pieces

Owner: Amara. Spec: [docs/VENDOR-DESIGN.md](../../../../../docs/VENDOR-DESIGN.md). Live demo with every piece on the real tokens: `/kit` (dev only, mock shell data). Request changes in `docs/vendor-build/06-REQUESTS.md`; never fork a component into your route folder.

**Engine and look.** shadcn (radix-nova) primitives live in `src/components/ui`; the look is entirely the tokens in `src/app/globals.css`, bridged to Tailwind: `bg-canvas`, `bg-surface`, `bg-surface-2`, `border-hairline`, `text-text` / `text-text-muted` / `text-faint`, `bg-accent` / `bg-accent-soft` / `text-on-accent`, `text-good` / `bg-good-soft` / `text-good-ink` (same for `warn`, `danger`), `rounded-card` (16) / `rounded-control` (10) / `rounded-pill`, `shadow-card` / `shadow-pop` / `shadow-glow-accent`; type: `text-hero`, `text-page-title`, `text-card-title`, `text-body`, `text-meta`, `text-eyebrow`. The shadcn aliases (`bg-background`, `text-muted-foreground`, `bg-popover`…) resolve to the same tokens, so both vocabularies are fine. No raw colour anywhere else; no `dark:` for anything a token covers. After any `npx shadcn@latest add -o <x>` run `node scripts/restyle-ui.mjs src/components/ui`.

## Contents

| Piece                                                                                                                                      | File                             | Client? |
| ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- | ------- |
| `vendorAction`, `ActionError`, `unwrap`, `requestMeta`, `describeError`                                                                    | `src/lib/actions.ts`             | server  |
| `ActionResult`, `ActionErrorCode` (client-safe types)                                                                                      | `src/lib/actions-types.ts`       | both    |
| `invokeEdgeFunction`, `EdgeFunctionError` (user JWT)                                                                                       | `src/lib/edge.ts`                | server  |
| `getVendorContext`, `getShellStats`, `getEntitlementsFor`, `featureLock`, `requireFeature`, `resolveLogoUrl`                               | `src/lib/vendor.ts`              | server  |
| `FEATURE_KEYS`, `Entitlements`, `hasFeature`, `lockReason`, `lockCopy`, `FEATURE_LABELS`                                                   | `src/lib/entitlements.ts`        | both    |
| `vendorRpc` (only for RPCs not in `Database` yet), `isMissingRelation`, row/JSON shapes                                                    | `src/lib/rpc.ts`                 | both    |
| `translateRaise` (Obi's `P0001` snake codes → sentences)                                                                                   | `src/lib/raise-translation.ts`   | both    |
| `ACCENTS`, `parsePreferences`, `accentAttributes`, `VendorPreferences`                                                                     | `src/lib/preferences.ts`         | both    |
| `marketDayFor`, `MARKET_DAYS`, `isMarketDay`                                                                                               | `src/lib/market-day.ts`          | both    |
| `formatNaira`, `compactNaira`, `formatRelativeTime`, `formatClock`, `formatDateTime`, `formatPhone`, `normalizePhone`, `initials`, `count` | `src/lib/format.ts`              | both    |
| `statusMeta`, `statusOptions`, `ORDER_STATUS` … `STATUS_MAPS`, `humanize`                                                                  | `src/lib/status.ts`              | both    |
| `parseTableSearchParams`, `toRange`, `buildHref`, `visibleRange`, …                                                                        | `src/lib/table-search-params.ts` | both    |
| `setStallOpen`, `setThemePreference`, `markNotificationsRead`, `logout`                                                                    | `src/lib/shell-actions.ts`       | server  |
| `useTableSearchParams` · `useMediaQuery`, `useIsDesktop` · `useIsMobile`                                                                   | `src/hooks/*`                    | client  |
| `AppShell`, `VendorSidebar`, `TopBar`, `StallControl`, `NotificationsMenu`, `UserMenu`, `Logo`, `ErrandMark`                               | `app-shell.tsx` … `logo.tsx`     | client  |
| `VendorProvider`, `useVendorShell`, `useOptionalVendorShell`                                                                               | `vendor-provider.tsx`            | client  |
| `MarketDayHero`                                                                                                                            | `market-day-hero.tsx`            | client  |
| `Surface`, `Card`, `CardHeader`, `CardTitle`, `CardMeta`, `CardActions`, `CardFooter`, `Well`, `Rows`                                      | `surface.tsx`                    | server  |
| `StatCard`, `Sparkline`                                                                                                                    | `stat-card.tsx`                  | server  |
| `PageHeader`, `Money`, `KeyValueList`, `KeyValue`                                                                                          | `display.tsx`                    | server  |
| `RelativeTime`, `CopyButton`, `UserChip`                                                                                                   | `display-client.tsx`             | client  |
| `StatusBadge`                                                                                                                              | `status-badge.tsx`               | server  |
| `EmptyState`, `ErrorState`, `HeroSkeleton`, `StatCardSkeleton`, `CardSkeleton`, `ListSkeleton`, `PageSkeleton`                             | `states.tsx`                     | server  |
| `DataTable` family (barrel `data-table/index.ts`), `DataTableSkeleton`                                                                     | `data-table/*`                   | client  |
| `ResponsiveDialog` family                                                                                                                  | `responsive-dialog.tsx`          | client  |
| `ConfirmDialog`                                                                                                                            | `confirm-dialog.tsx`             | client  |
| `toast`, `AhiaToaster`                                                                                                                     | `toast.tsx`                      | client  |
| `Gate`, `LockedState`                                                                                                                      | `gate.tsx`                       | client  |
| `SupportChannels` (support links in a sentence; props from `getSupportLinks`)                                                              | `support-channels.tsx`           | both    |
| `MoneyInput`, `PhoneInput`, `OtpInput`, `InputField`, `TextareaField`, `SelectField`, `SwitchField`, `MoneyField`, `PhoneField`            | `fields.tsx`                     | client  |
| `TrendChart`, `BarsChart` + the shadcn chart primitives                                                                                    | `chart.tsx`                      | client  |
| `ThemeProvider`                                                                                                                            | `theme-provider.tsx`             | client  |

---

## The action pattern

Every write goes through `vendorAction`. It validates, resolves the signed-in owner's stall (`ctx.vendorId`), checks the entitlement named in `feature`, runs your handler on the cookie-bound client (RLS as the owner), audits non-RPC writes through `vendor_log_event` (with the browser's IP/UA), revalidates, and returns a discriminated result instead of throwing into React.

```ts
// src/app/(vendor)/menu/_lib/actions.ts
'use server';
import { z } from 'zod';
import { unwrap, vendorAction } from '@/lib/actions';

const schema = z.object({ id: z.string().uuid(), available: z.boolean() });

export const setAvailability = vendorAction(
  'menu.availability',
  async (sb, input: z.infer<typeof schema>) =>
    unwrap(
      await sb.rpc('vendor_set_menu_availability', { _id: input.id, _available: input.available }),
    ),
  { schema, feature: 'menu', revalidate: ['/menu'] },
);
```

```ts
export type ActionResult<T> =
  { ok: true; data: T } | { ok: false; error: string; code: ActionErrorCode };
// codes: unauthenticated · forbidden · no_vendor · feature_locked · invalid_input · not_found · conflict · rpc_missing · rejected · unknown
```

- Vendor RPCs audit themselves. For a direct table write pass `audit: true` (or `{ meta: (input, output) => ({…}) }`) — only actions whitelisted in `vendor_log_event` are accepted.
- `unwrap(await sb.rpc(...))` throws the PostgREST error so the wrapper can translate it. Obi's RPCs raise `P0001` with a snake code (`wrong_state`, `vendor_suspended`, `feature_locked` + `details`/`hint`…); `translateRaise` turns them into sentences.
- Throw `new ActionError('That item is already off the menu')` to return a verbatim message.
- Client side: `const r = await setAvailability(input); if (!r.ok) toast.error('Could not update', { description: r.error })` — or let `ConfirmDialog` do it.
- RPCs the generated types do not know yet: `vendorRpc(sb, 'vendor_entitlements', { _vendor_id })`. Move to `sb.rpc()` once `pnpm db:types` catches up.

`invokeEdgeFunction('bank-resolve', { bank_code, account_number })` calls an Edge Function as the signed-in vendor (user JWT). No secret exists in this app; a function answering `{ configured: false }` is the provider's "not configured" state — render it, never fake success.

---

## The shell

`app/(vendor)/layout.tsx` resolves the stall once (`getVendorContext`, `getShellStats`) and renders `<VendorProvider value={…}><AppShell>{children}</AppShell></VendorProvider>`. Anything inside can read the shell:

```tsx
const { user, vendor, entitlements, counts, lastAttendance, setIsOpen } = useVendorShell();
```

- `AppShell`: canvas, `VendorSidebar` (264px full / 72px rail / phone drawer, `Ctrl/⌘+B`, `sidebar_state` cookie, tablets start collapsed), `TopBar` (phone: menu · logo · bell; desktop: toggle · `StallControl` · bell · account), content container (max 1280, gutters 16/24/32).
- `StallControl` is a real `switch`: open is immediate; close opens a `ConfirmDialog` with an optional note; both call `setStallOpen` → `vendor_set_open` (attendance + audit). The tooltip reads `Opened 08:12 by Ngozi` from `vendor_dashboard_today.last_attendance`.
- `NotificationsMenu` reads `vendor_notifications` (60s poll while visible), marks all read through `vendor_mark_notifications_read`.
- `UserMenu`: Profile / Security / Settings, the theme segment (next-themes + `vendor_update_preferences`), Log out → `ConfirmDialog` → `logout()` (audits `auth.logout`, signs out).
- The root layout applies the saved accent and theme on `<html>` (`data-accent`, `--accent-h`, next-themes default) so there is no flash.

Page body:

```tsx
export default async function OrdersPage() {
  const lock = await featureLock('orders');
  if (lock) return <LockedState feature="orders" reason={lock.reason} />;
  return (
    <>
      <PageHeader
        title="Orders"
        description="Accept, prepare, hand over."
        actions={<Button>…</Button>}
      />
      …
    </>
  );
}
```

---

## Surfaces, stats, hero

```tsx
<Card>
  <CardHeader>
    <div><CardTitle>Today's orders</CardTitle><CardMeta>Since 06:00 · Nkwọ</CardMeta></div>
    <CardActions><Button variant="outline" size="sm">See all</Button></CardActions>
  </CardHeader>
  <Rows>{rows.map(r => <div key={r.id}>…</div>)}</Rows>
  <CardFooter>3 of 14 today</CardFooter>
</Card>
<Well>surface-2 inside a surface — totals, quiet notes</Well>

<StatCard title="Sales today" value={formatNaira(184600)} hint="+₦12,400 vs yesterday" trend="up" icon={WalletIcon} tone="good" sparkline={[64, 82, 121, 98, 143]} href={'/wallet' as Route} hrefLabel="Open wallet" />

<MarketDayHero marketDay={today.market_day} attention={`${count(n, 'order')} waiting for you.`} />
```

A surface has a shadow or a hairline, never both; nothing is boxed twice. `Surface` carries `min-w-0` so grid children never widen the page.

---

## DataTable

```tsx
// _components/columns.tsx ('use client')
const col = createAhiaColumnHelper<OrderRow>();
export const columns = col.columns([
  col.accessor('ref', { header: ({ column }) => <DataTableColumnHeader column={column} title="Order" />, cell: ({ getValue }) => <span className="font-semibold">#{getValue()}</span>, enableHiding: false }),
  col.accessor('status', { header: 'Status', enableSorting: false, cell: ({ getValue }) => <StatusBadge kind="order" value={getValue()} dot /> }),
  col.accessor('total_kobo', { header: ({ column }) => <DataTableColumnHeader column={column} title="Total" />, cell: ({ getValue }) => <Money kobo={getValue()} />, meta: { align: 'right', sortDescFirst: true } }),
]);

// _components/orders-table.tsx ('use client')
<DataTable columns={columns} data={rows} total={total} page={params.page} size={params.size} sort={params.sort} dir={params.dir} caption="Orders"
  rowActions={(o) => <DropdownMenuItem onSelect={() => …}>View</DropdownMenuItem>} rowActionsLabel={(o) => `Actions for order ${o.ref}`}>
  <DataTableToolbar searchPlaceholder="Search orders…">
    <DataTableFacetedFilter paramKey="status" title="Status" options={statusOptions('order')} />
  </DataTableToolbar>
</DataTable>
```

URL contract `?page=&size=&sort=&dir=&q=&<facet>=a,b` (server parses with `parseTableSearchParams`, pages with `toRange`). Below 480px rows stack into label/value pairs (`stack` prop; the cell label is `meta.label`, a string header, or the humanised column id). `DataTableSkeleton columns={5}` in `loading.tsx`. `renderRowDetail` opens a slot on row click — render a `ResponsiveDialog` there.

---

## Dialogs and toasts

```tsx
<ConfirmDialog
  trigger={<Button variant="destructive">Delete item</Button>}
  variant="destructive" title="Delete Jollof rice?" description="Customers stop seeing it immediately."
  confirmLabel="Delete item" requireReason
  onConfirm={(reason) => deleteItem({ id, reason: reason ?? '' })}
  successToast={{ title: 'Item deleted' }}
/>
// Controlled from a menu item: open={confirm === 'delete'} onOpenChange={(o) => !o && setConfirm(null)}
// Optional note: requireReason={{ optional: true, label: 'Note (optional)' }} · typed guard: typedConfirmation="CANCEL"

<ResponsiveDialog open={open} onOpenChange={setOpen}>
  <ResponsiveDialogTrigger asChild><Button>Add item</Button></ResponsiveDialogTrigger>
  <ResponsiveDialogContent>
    <ResponsiveDialogHeader><ResponsiveDialogTitle>Add a menu item</ResponsiveDialogTitle></ResponsiveDialogHeader>
    <ResponsiveDialogBody><form id="item-form">…</form></ResponsiveDialogBody>
    <ResponsiveDialogFooter>
      <ResponsiveDialogClose asChild><Button variant="outline">Cancel</Button></ResponsiveDialogClose>
      <Button type="submit" form="item-form">Save item</Button>
    </ResponsiveDialogFooter>
  </ResponsiveDialogContent>
</ResponsiveDialog>

toast.success('Stall open', { description: 'Customers can see you now.' });
toast.error('Could not save', { description: r.error });
toast.warn('Low stock', { action: { label: 'See inventory', onClick } });
await toast.promise(save(), { loading: 'Saving…', success: 'Saved', error: 'Could not save' });
```

Dialog at `md+`, bottom drawer below. Always a title. Never `window.confirm`, `alert` or `sonner`.

---

## Gate

```tsx
<Gate feature="analytics"><RevenueChart … /></Gate>           // locked → LockedState with the reason + the way back
<Gate feature="branding" compact>…</Gate>                     // inline row inside a card
<LockedState feature="payouts" reason={lock.reason} />        // server-decided pages (featureLock)
```

The gate is UX; the server refuses too — pass `feature` to `vendorAction` or call `requireFeature('analytics')` in loaders.

---

## Fields

```tsx
const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues });
<form onSubmit={form.handleSubmit(onSubmit)} noValidate>
  <InputField control={form.control} name="name" label="Item name" help="As customers see it" />
  <TextareaField control={form.control} name="tagline" label="Short description" />
  <SelectField
    control={form.control}
    name="category"
    label="Category"
    placeholder="Pick one"
    options={[{ value: 'rice', label: 'Rice dishes' }]}
  />
  <MoneyField control={form.control} name="price_kobo" label="Price" /> // integer kobo in the form
  <PhoneField control={form.control} name="phone" label="Phone" /> // E.164 in the form
  <SwitchField
    control={form.control}
    name="available"
    label="Available today"
    help="Customers can order it now"
  />
</form>;
// Standalone: <MoneyInput value={kobo} onChange={setKobo} /> · <PhoneInput value={e164} onChange={set} /> · <OtpInput value={code} onChange={set} onComplete={verify} />
```

Every control is 16px on phones (no iOS zoom), 14px from `md`. Labels 13.5/500, help and errors 12.5.

---

## Display

```tsx
<Money kobo={row.total_kobo} />                          // ₦4,350
<Money kobo={tx.signed_kobo} tone="auto" />             // +₦2,500 in good-ink / −₦2,500
<RelativeTime value={row.placed_at} />                  // "6m ago", full Lagos time in a tooltip
<UserChip name={o.customer_name} phone={o.customer_phone} size="sm" />
<CopyButton value={order.pickup_code} label="Copy pickup code" toastLabel="Pickup code" />
<StatusBadge kind="payout" value={row.status} dot />    // kinds: order payout transaction transactionType vendor subscription kyc inventoryEvent
<KeyValueList columns={2}><KeyValue label="Market">Nkwọ market</KeyValue></KeyValueList>
<EmptyState icon={ClipboardListIcon} title="No orders yet today" description="They land here the moment a customer places one." action={<Button>…</Button>} />
<ErrorState variant="inline" title="Some items did not save" message="Two prices were below ₦50." />
<TrendChart data={days.map(d => ({ label: d.market_day, value: d.revenue_kobo }))} name="Sales" format={compactNaira} tooltipFormat={formatNaira} />
<BarsChart data={hours} name="Orders" tickInterval={2} />
```

---

## Copy and states

The vendor's vocabulary: stall, kitchen, customers, runners, market day. Sentence case, active voice, buttons say what happens ("Close stall", not "Submit"). Loading = skeletons in the shape of the content; empty = a sentence and a button; error = what happened and what to do next. Every icon-only button has an `aria-label`.
