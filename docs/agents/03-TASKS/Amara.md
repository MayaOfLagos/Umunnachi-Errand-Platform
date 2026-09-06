# Amara — Foundation kit

Port 3101 · Branch `agent/amara` · Worktree `C:\Users\DELL\errand_app-wt\amara`

You build the shared pieces every page agent consumes, so they build pages the same way and nobody re-invents a table. Ship the first batch fast and announce it; polish after. Load the Vercel `shadcn` skill, `react-expert`, `typescript-pro`.

## You own

`apps/admin-web/src/components/admin/**` · `src/lib/actions.ts` · `src/lib/edge.ts` · `src/lib/table-search-params.ts` · `src/lib/status.ts` · `src/lib/csv.ts` · `src/hooks/**` · `src/app/(admin)/kit/**` (living demo page, not in the nav) · `src/app/icon.svg`, `src/app/manifest.ts`, `src/app/robots.ts`. You do not edit `components/ui/**`; if a primitive needs a variant, wrap it in `components/admin/`.

## Batch 1 — announce within ~45 minutes

- `lib/actions.ts` — `adminAction<TInput, TOutput>(name, fn, opts?)`: builds the server client, asserts `has_role(auth.uid(),'admin')`, runs `fn(sb, input)`, catches and normalises errors (Postgres `42501` → "You don't have permission", `23505` → friendly duplicate message, RPC `raise exception` text passed through), `revalidatePath` for paths in `opts.revalidate`, returns `{ ok: true, data } | { ok: false, error }`. The RPCs write `audit_log` themselves; for actions that are not RPCs, `adminAction` inserts the audit row (`action = name`, entity from opts). Export a `type ActionResult<T>`.
- `lib/edge.ts` — `import 'server-only'`; `invokeEdgeFunction(name, body)` POSTs to `${NEXT_PUBLIC_SUPABASE_URL}/functions/v1/${name}` with `Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}` from env; throws a clear error if the key is absent. The only sanctioned use of the service key from admin-web.
- `lib/table-search-params.ts` — zod-parsed `?page` (1-based) `?size` (10/20/50, default 20) `?sort` `?dir` `?q` plus arbitrary facet keys; `toRange(page,size)`; `buildHref(params, patch)` for links.
- `lib/status.ts` — maps for `order_status`, `payment_intent_status`, payout status, runner status, vendor status, notification status, offer status → `{ label, tone: 'default'|'secondary'|'destructive'|'outline'|'success'|'warning' }`. Extend `Badge` with `success` and `warning` visual tones inside `components/admin/status-badge.tsx` using tokens + `dark:` variants (do not edit `ui/badge.tsx`).
- `components/admin/data-table/` — `DataTable` on `@tanstack/react-table` in **manual** mode (server pagination/sorting via URL state): props `columns, data, total, page, size, sort, dir, emptyState?, isLoading?`; `DataTableColumnHeader` (sort toggle writes URL); `DataTableToolbar` (search input debounced into `?q`, slot for facet filters, view-options for column visibility); `DataTableFacetedFilter` (Popover + Command, multi-select writes `?status=a,b`); `DataTablePagination` (Pagination primitive + page-size Select); `DataTableRowActions` (DropdownMenu trigger with `MoreHorizontal`). Skeleton rows while `isLoading`.
- `components/admin/confirm-dialog.tsx` — `ConfirmDialog` on `AlertDialog`: `title, description, confirmLabel, variant ('default'|'destructive'), requireReason?, onConfirm(reason?) => Promise<ActionResult>`; disables + spinner while pending, toasts result, closes on success.
- `components/admin/responsive-dialog.tsx` — `Dialog` ≥ `md`, `Drawer` below (`useMediaQuery('(min-width: 768px)')`), with Header/Body/Footer subcomponents sharing one API.
- `components/admin/page-header.tsx` — title, description, actions slot, optional back link; consistent spacing under the sticky `AdminHeader`.
- `components/admin/empty-state.tsx` — wraps `Empty` (icon, title, description, action).
  Commit, typecheck, log `@all MERGED-READY: Amara batch 1 — request merge`, message `main`.

## Batch 2

`relative-time.tsx` (client; tooltip with full date) · `money.tsx` · `detail-list.tsx` (`Item`-based key/value grid) · `user-chip.tsx` (Avatar initials + name + phone/email) · `copy-button.tsx` · `csv-export-button.tsx` + `lib/csv.ts` (client-side CSV from rows, RFC 4180 quoting) · `date-range-picker.tsx` (Popover + Calendar range → `?from=&to=`) · `json-viewer.tsx` (collapsible pretty JSON; before/after diff mode for the audit log) · `kbd` hints for the command palette if you have time · `icon.svg`, `manifest.ts` (name "Errand Admin", `display: standalone`, theme/background from tokens' hex equivalents, icons from `icon.svg`), `robots.ts` (disallow all).

## Batch 3

Work `06-REQUESTS.md` items addressed to you. Keep `/kit` in sync: every component demonstrated with real props, light and dark screenshots in your report. Write `components/admin/README.md` — one snippet per component, the URL-state contract, and the action pattern.

## Acceptance

Every component typed, documented in the README, shown on `/kit`, screenshot desktop + mobile + dark · `adminAction` used by at least one real action in another agent's branch without modification (ask Okoro) · no `any` · no edits outside your ownership.
