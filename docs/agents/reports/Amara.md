# Report — Amara · Foundation kit

Branch: `agent/amara` · Worktree: `C:\Users\DELL\errand_app-wt\amara` · Port: 3101 (server stopped when not screenshotting)

## Status

review as of 16:25. Typecheck: green · Lint: green · Last commit: c67117d `[Amara] csv: write the BOM as a code point` on top of 2ba5771 `[Amara] Batch 2: …` (main c024139 merged in). Batch 1 is on main (6cc9598); batch 2 is MERGE-READY. Dev server stopped.

## What was built

### Batch 1 (merged to main as 6cc9598)

- `src/lib/actions.ts` — `adminAction(name, fn, opts)` → `(input) => Promise<ActionResult<T>>`: zod `schema`, `has_role(uid,'admin')` gate, PG/PostgREST error mapping (42501, 23505, 23503, 23514, P0001 pass-through, PGRST116, PGRST202), optional `audit` insert for non-RPC writes, `revalidate` paths. `ActionError`, `unwrap`, `describeError`, `AdminClient`.
- `src/lib/edge.ts` — `invokeEdgeFunction`, `isEdgeConfigured`, `EdgeFunctionError` (server-only; only reader of the service key).
- `src/lib/table-search-params.ts` — `parseTableSearchParams`, `toRange`, `pageCount`, `visibleRange`, `facet`/`facetOne`, `hasActiveFilters`, `serializeTableSearchParams`, `buildHref`, `clearFiltersPatch`.
- `src/lib/status.ts` — 13 vocabularies keyed by the generated enums; `statusMeta`, `statusOptions`, `humanize`, order-status groupings, `CREDIT_TRANSACTION_TYPES`.
- `src/hooks/use-table-search-params.ts`, `src/hooks/use-media-query.ts`.
- `src/components/admin/` — `StatusBadge`, `EmptyState`, `ErrorState`, `PageHeader`, `PageShell`, `ConfirmDialog`, `ResponsiveDialog` family, `data-table/*` (TanStack Table v9 manual mode).
- `/kit` demo + `components/admin/README.md`.

### Batch 2 (agent/amara, MERGE-READY)

- Polish from the batch-1 screenshot pass: out-of-range `?page=` state ("Nothing on this page · Go to page N", summary "Page N is past the end"), optimistic facet selection, drawer footer primary-on-top.
- `DataTable` row slots for R-6: `rowActions={(row) => <DropdownMenuItem…/>}` (+ `rowActionsLabel`) appends the `⋯` column; `renderRowDetail={(row, close) => <Sheet…/>}` makes rows clickable/keyboard-activatable.
- `money.tsx` `Money` · `relative-time.tsx` `RelativeTime` + `formatDateTime` (Lagos tooltip, 60 s tick) · `detail-list.tsx` `DetailList`/`DetailItem` (`<dl>` on `Item`) · `user-chip.tsx` `UserChip` (Chidi's API + `email`/`secondary`/`avatarUrl`) · `copy-button.tsx` `CopyButton` · `csv-export-button.tsx` + `lib/csv.ts` (RFC 4180, BOM, formula neutralisation, `getRows` async mode) · `date-range-picker.tsx` `DateRangePicker` (alias `DateRangeFilter`; presets, Apply, local-date keys, controlled mode) · `json-viewer.tsx` `JsonViewer` = `JsonTree` (collapsible, copy) / `JsonDiff` (Chidi's diff lifted, `hideUnchanged`, change count) · `markdown-preview.tsx` (Chidi's, unchanged).
- `src/app/icon.svg`, `manifest.ts` (Errand Admin, standalone, #ffffff / #171717), `robots.ts` (disallow all).
- `lib/actions.ts`: typing workaround removed after the `@supabase/ssr` 0.12 bump — `AdminClient = Awaited<ReturnType<typeof createServerClient>>` typechecks `rpc` args and inserts directly.
- `/kit`: row-detail Sheet using every batch-2 primitive, DateRangePicker + CsvExportButton in the toolbar, JsonViewer tree + diff, MarkdownPreview (with a `<script>` in the sample to show it stays literal), primitives strip. README extended.

## Endpoints introduced or requested

| Kind    | Name                                | Status                 | Notes                                                                           |
| ------- | ----------------------------------- | ---------------------- | ------------------------------------------------------------------------------- |
| action  | `kit.ping` (`/kit/_lib/actions.ts`) | local                  | Demo only; reads `audit_log` count, writes nothing.                             |
| request | R-Amara-1 → main                    | done (main c52b9bd)    | `@supabase/ssr` 0.12; workaround removed in batch 2.                            |
| request | R-Amara-2 → Obi                     | open → Obi batch 3     | `audit_log` admin insert policy for `adminAction({ audit })`. Verify on merge.  |
| request | R-6 (Chidi → Amara)                 | done (batch 2)         | JsonViewer diff, DataTable row slots, UserChip; answer written in 06-REQUESTS.  |

## Screenshots (looked at, not just taken)

All under `C:\Users\DELL\errand_app-wt\amara\.qa\shots\`.

| Page / state                                   | Desktop                             | Mobile                                | Dark                        |
| ---------------------------------------------- | ----------------------------------- | ------------------------------------- | --------------------------- |
| /kit full page                                 | `kit.png`                           | `kit-mobile.png`                      | `kit-dark.png`              |
| DataTable filtered / out-of-range page         | `kit-table-filtered.png`, `kit-table-out-of-range.png` | —                  | —                           |
| Facet popover (optimistic checks) / view menu  | `kit-facet-open.png`, `kit-view-options.png` | —                            | `kit-table-dark-facet.png`  |
| Row actions menu                               | `kit-row-actions.png`               | —                                     | —                           |
| Row-detail Sheet (DetailList, UserChip, Money, RelativeTime, CopyButton, JsonViewer) | `kit-row-sheet.png` | `kit-row-sheet-mobile.png` | —                   |
| ConfirmDialog destructive (reason + typed)     | `kit-confirm-destructive.png`       | `kit-confirm-mobile.png`              | —                           |
| ConfirmDialog outcomes (pending / rejected / forbidden / success toast) | `kit-row-confirm-error.png`, `kit-confirm-forbidden.png`, `kit-confirm-success-toast.png` | — | — |
| ResponsiveDialog form                          | `kit-responsive-dialog.png`         | `kit-responsive-drawer-mobile.png`    | —                           |
| DateRangePicker open / applied                 | `kit-date-range.png`, `kit-date-range-applied.png` | —                      | —                           |
| CSV export toast                               | `kit-csv-toast.png`                 | —                                     | —                           |
| JsonViewer tree + diff                         | (in `kit.png`)                      | —                                     | `kit-json-dark.png`         |

Zero console errors / page errors across every run (the harness fails on any).

## Actions exercised against seeded data

- `kit.ping` through `adminAction` from the QA admin session: ok → `{ ok: true, data: { auditRows: 10, … } }` and success toast; `reject` → verbatim `ActionError` message inline + error toast, dialog stays open; `forbidden` (PG 42501) → "You don't have permission to do that." No writes (by design).

## Decisions I made alone (review these)

- `adminAction` writes an audit row only when `opts.audit` is given (RPCs audit themselves). If that insert fails the action returns `ok: false` "saved but not audited" rather than silently succeeding.
- Sorting has no "cleared" third state (`enableSortingRemoval: false`); Reset returns to the page default.
- `size` stays in the URL when changed (only `page=1` and `size=20` are stripped).
- Added `PageShell`, `ErrorState`, `DataTableSkeleton`, `DataTableViewOptions`, `MarkdownPreview`, `formatDateTime` beyond the task list.
- Status tints (emerald/amber/sky-free) are the only non-token colours, with `dark:` variants.
- `UserChip` is a client component (its link stops row-click propagation); Chidi's server-safe version would have thrown when rendered from a Server Component with the `onClick`.
- `DateRangePicker` writes the URL on Apply/preset (not on every calendar click) to avoid a server round-trip mid-selection; keys are local dates (`format(d, 'yyyy-MM-dd')`), not `toISOString()`.
- CSV: cells starting with `=`/`@` are apostrophe-prefixed; `+`/`-` are not (phone numbers).
- `growth/*` in Chidi's branch: lifted `user-chip`, `json-diff`, `date-range-filter`, `markdown-preview` into the kit with compatible props; asked him to delete his copies after merging.

## Known gaps / follow-ups

- Shell (not mine): the sidebar user avatar ("N") paints over page content at the bottom-left on mobile in every mobile screenshot.
- `RelativeTime` server render can differ from the client by a minute (suppressed hydration warning by design).
- `CsvExportButton` exports what you hand it; full exports need a `getRows` server action per page.
- Announce/`kbd` command-palette hints: not built (optional in the task).

## Notes for the supervisor

- Batch 2 merges cleanly on main c52b9bd (already merged into the branch, install done).
- After merge, Chidi should switch `components/growth/*` imports to `@/components/admin/*` and delete his copies (R-6 answer lists the paths).
- R-Amara-2 (audit insert policy) — please confirm it rode along with Obi batch 3; otherwise `adminAction({ audit })` reports "saved but not audited".
