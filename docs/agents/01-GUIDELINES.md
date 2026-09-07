# Working guidelines for the admin build agents

Read this whole file before you touch anything. Then read [02-CONTRACT](./02-CONTRACT.md), your task file in [03-TASKS](./03-TASKS/), and the current [04-BOARD](./04-BOARD.md) and tail of [05-LOG](./05-LOG.md). Re-read the board and log tail before each work session and before every merge from `main`.

Absolute paths used below: **repo root** `C:\Users\DELL\errand_app` (the supervisor's checkout, on `main`) and **coordination dir** `C:\Users\DELL\errand_app\docs\agents\`. Your own worktree is `C:\Users\DELL\errand_app-wt\<your-name>` on branch `agent/<your-name>`.

## 1. Where you work, and what you never touch

- **Your worktree, your branch.** All code changes happen inside your worktree. Commit there, often, with clear messages prefixed `[<Name>]`. Never run git commands against the supervisor's checkout. Never push. Never merge into `main` — the supervisor does that.
- **First thing in your worktree**: `pnpm install` at the worktree root, copy `C:\Users\DELL\errand_app\.env.local` and the `C:\Users\DELL\errand_app\.qa\` folder into the worktree root, then `pnpm --filter @errand/admin-web typecheck` to confirm a green baseline before you change anything.
- **Own only your slice.** Your task file lists the route folders, component folders and files you own. Create new files only inside those. If you need something outside them, it is a request (section 6), not an edit.
- **Frozen for everyone except the named owner:**

| Path                                                                                                                                                                                   | Owner                    | Why                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | --------------------------------------------------------------- |
| `apps/admin-web/src/components/ui/**` (all shadcn primitives)                                                                                                                          | nobody (supervisor only) | Superset already installed. Need another primitive? Request it. |
| `apps/admin-web/src/components/admin/**`, `src/lib/actions.ts`, `src/lib/table-search-params.ts`, `src/lib/status.ts`, `src/hooks/**`                                                  | **Amara** (foundation)   | The shared kit. Everyone consumes; one person maintains.        |
| `apps/admin-web/src/components/app-sidebar.tsx`, `admin-header.tsx`, `nav-*.tsx`, `src/app/layout.tsx`, `src/app/(admin)/layout.tsx`, `globals.css`, `next.config.js`, `middleware.ts` | supervisor               | Shell.                                                          |
| `supabase/migrations/**`, `supabase/seed.sql`, `packages/db-types/**`, `scripts/seed-demo.mjs`, `supabase/functions/**`                                                                | **Obi** (schema & data)  | One writer for the database and the generated types.            |
| `package.json`, `pnpm-lock.yaml`, any `package.json` in `apps/*` or `packages/*`                                                                                                       | supervisor               | Everything you need is installed. Need a package? Request it.   |
| `docs/agents/**` except your own report and your own board row                                                                                                                         | see section 5            | Coordination files have their own rules.                        |

- **Never** run `supabase db push`, `pnpm db:types`, `pnpm db:seed:demo`, `supabase functions deploy`, `pnpm add`, `npx shadcn add`, or edit `.gitignore`. Obi runs the database commands; the supervisor runs the rest.
- **Dev server — only while you screenshot.** This machine has 16 GB and eight worktrees; a running Next dev server costs 0.6–1.5 GB, and on the first run the box ran out of memory and every agent died. So: start it only when you are about to run the QA harness, from your worktree `cd apps/admin-web && pnpm exec next dev -p <your port>` in the background (the package's `dev` script hard-codes 3003, so call Next directly), take your screenshots, then **stop it**: find the PID with `netstat -ano | findstr :<port>` and run `taskkill /PID <pid> /T /F`. Typecheck, lint and server actions do not need a running server. Never use port 3003 — that is the product owner's own server. Never leave a server running when you finish or when you go idle waiting on a merge.

- **Outages happen; make them cheap.** The account's session limit and the machine's memory have both killed every agent at once. So: commit WIP at least every 20–30 minutes and whenever a unit typechecks (`[<Name>] wip: <what>`); keep your board row's "Current step" precise enough for a stranger to continue; keep your report's Status current; and read [07-RESUME.md](./07-RESUME.md) first whenever you are resumed or spawned as a replacement — it says exactly where each branch is and what comes next.

## 2. Stack facts you will trip over otherwise

- **Next.js 15, App Router, `typedRoutes: true`.** Links to routes that do not exist yet must be cast: `href={'/payouts' as Route}` with `import type { Route } from 'next'`. Server Components by default; add `'use client'` only where you use state, effects or event handlers.
- **Supabase.** Hosted project, no Docker. Server reads: `createServerClient()` from `@errand/api-client/server` (cookies, RLS as the signed-in admin). Client reads/subscriptions: `createBrowserClient()` from `@errand/api-client/browser`. **Never** import `@errand/api-client/admin` (service role) from anything under `src/app` or `src/components` — RLS and `has_role` are the security model; the admin views are `security_invoker` on purpose.
- **Types** come from `packages/db-types` (`Database['public']['Views']['admin_x']['Row']`, `['Functions']['fn']['Args']`). Until Obi's migration for your view lands on `main`, declare a local type that matches the contract and swap it for the generated one when you merge. Never hand-edit `database.ts`.
- **RLS gotchas**: policy cycles produce "infinite recursion detected"; geography columns come back as hex EWKB strings; PostgREST bulk inserts need identical keys on every row; `.in()` on a view applies after the view's own `limit`.
- **Money is integer kobo** everywhere. Format with `formatNaira` from `@/lib/format`. Timestamps are ISO strings; show them with `formatRelativeTime` and a full-date tooltip.
- **Tailwind v4 + shadcn `radix-nova`** in admin only. Components import `cn` from the `cn` package (shadcn files) or `@/lib/utils` (ours) — both fine. Theme tokens only (`bg-background`, `text-muted-foreground`, `border-border`…); no raw hex, no ad-hoc palette classes for surfaces. Icons: lucide, `size-4` default.
- **Dark mode** exists (class strategy). Everything you build must look right in both; use tokens and `dark:` variants for the few hard-coded colours (status tints).
- **Env.** Secrets (`SUPABASE_SERVICE_ROLE_KEY`, `PAYSTACK_SECRET_KEY`, SMTP, VAPID…) are read from `process.env` on the server only. They are never written to `admin_settings`, never rendered, never logged. If a provider key is absent, the feature degrades to a clear "not configured" state — it does not crash and it does not fake success.

## 3. How to build a page (the house pattern)

```
src/app/(admin)/<route>/
  page.tsx            server component: parse search params → load data via
                      src/app/(admin)/<route>/_lib/queries.ts → render
  loading.tsx         skeleton matching the page's shape
  _lib/queries.ts     typed reads (views/tables) — one function per query
  _lib/actions.ts     'use server' actions, each wrapped in adminAction()
  _components/*.tsx   page-specific client components (table columns, dialogs)
  [id]/page.tsx       detail pages, same structure
```

- **Reads** go through views (`admin_*`) when the row needs joins; direct tables only for simple own-shape reads. Paginate on the server (`.range()`), count with `{ count: 'exact', head: false }`.
- **Writes** are server actions in `_lib/actions.ts`, wrapped in `adminAction()` from `@/lib/actions` (Amara's kit): it verifies the admin, runs your function, writes an `audit_log` row, `revalidatePath`s, and returns `{ ok, data | error }`. Inside, call the RPC (`sb.rpc('admin_suspend_vendor', {...})`). No client-side mutations of tables.
- **Tables** use `DataTable` from `@/components/admin/data-table` with URL state (`?page=&size=&sort=&dir=&q=&<facets>`), a toolbar (search + faceted filters), sortable column headers, a row-actions `DropdownMenu`, and designed empty/loading/error states. Do not build a second table system.
- **Create/edit**: `ResponsiveDialog` (Dialog on desktop, Drawer on mobile) containing a `Field`-based form (react-hook-form + zod schema in `_lib/schemas.ts`), inline validation, disabled state while pending, toast on result.
- **Destructive**: `ConfirmDialog` (AlertDialog) with the consequence spelled out and, where the RPC needs it, a reason field. Never a plain `Dialog` for destructive confirmation.
- **Detail pages**: header (title, status badge, key meta, actions right), then cards in a `lg:grid-cols-3` layout — main content 2/3, side facts 1/3. `Sheet` for a quick peek from a list row when a full page would be too much.
- **Toasts**: `import { toast } from '@/components/ui/toast'` then `toast.add({ title: 'Vendor suspended', description: 'Eke Kitchen is hidden from customers.', type: 'success' })`. Types: `success | error | warning | info | loading`. Use `toast.promise(promise, { loading, success, error })` for long actions. The `<Toaster>` is already mounted in the root layout.
- **Metadata**: every page exports `metadata = { title: 'Live orders' }` (the layout template appends "· Errand Admin"). Dynamic pages use `generateMetadata`.
- **Copy**: plain English, sentence case, no Igbo yet. Labels name the thing ("Suspend vendor"), toasts state what happened ("Vendor suspended"), errors say what to do next.
- **Accessibility**: every icon-only button has `aria-label`; dialogs have titles; tables have header cells; focus is visible.

Reach for the shadcn primitive first; `npx shadcn@latest docs <name>` (run from `apps/admin-web`) prints usage for any component, including the new ones: `field`, `item`, `empty`, `kbd`, `spinner`, `input-group`, `button-group`, `native-select`, `combobox`, `toggle-group`, `resizable`. The Vercel `shadcn` skill and the `nextjs-developer`, `react-expert`, `typescript-pro` skills are available to you; load what you need.

## 4. Quality bar before you report anything done

1. `pnpm --filter @errand/admin-web typecheck` — green.
2. `pnpm --filter @errand/admin-web lint` — green.
3. `pnpm exec prettier --write <your files>`.
4. Screenshots through the harness, desktop and mobile, for every page and every dialog state you built:
   `node scripts/qa/shot.mjs --url http://localhost:<port>/<route> --out .qa/shots/<name>.png` (add `--mobile`, `--dark`, `--click "<selector>"` as needed). Run `node scripts/qa/login.mjs --base http://localhost:<port>` once first. Look at every screenshot yourself with the Read tool. If something is off, fix it; do not attach a screenshot you would not sign.
5. Exercise every action once against real seeded data and confirm the row changed, the audit entry exists, the toast showed.
6. Load the `code-reviewer` skill and review your own diff. Fix what it finds.
7. Commit on your branch. Update your board row. Write your report. Message `main`.

## 5. Coordination files — how to use each one

| File                   | Who writes                                                                                                               | How                                                                                                                                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `04-BOARD.md`          | each agent, own row only                                                                                                 | Edit your row: status, current step, blockers, last commit, last updated. Re-read the file immediately before editing it; keep the edit to your row.                                                                                                             |
| `05-LOG.md`            | everyone, append only                                                                                                    | **Never open it in an editor. Append a line:** `echo "[$(date +%H:%M)] [Okoro] merged main; adopting DataTable" >> "C:/Users/DELL/errand_app/docs/agents/05-LOG.md"`. Prefix with `@main` for the supervisor, `@Obi`/`@Amara` for owners, `@all` for broadcasts. |
| `06-REQUESTS.md`       | requester adds, owner resolves                                                                                           | Append a request block (template inside). The owner sets its status and answers under it. A view/RPC request also goes into the contract.                                                                                                                        |
| `02-CONTRACT.md`       | any agent may append a **PROPOSED** section for their domain; Obi promotes it to **IMPLEMENTED** with the migration name | Never edit another domain's implemented section.                                                                                                                                                                                                                 |
| `reports/<Name>.md`    | you only                                                                                                                 | Running notes → final report (template in `reports/_TEMPLATE.md`). Decisions you made alone go here.                                                                                                                                                             |
| `main` via SendMessage | anyone                                                                                                                   | For anything that blocks you right now, or a decision that is not yours: send a message to `main`. First line = the ask. Include what you tried.                                                                                                                 |

Read before write: the log tail (`tail -40`) and the board, every time you sit down. The supervisor announces merges to `main` there (`@all MERGED: Obi views batch 1 — merge main now`). When you see one that touches your work, `git merge main` in your worktree, resolve, typecheck.

## 6. Requests and dependencies

- Need a **view or RPC**: write the exact shape (columns with types / args and return) into `02-CONTRACT.md` under your domain as PROPOSED, append a request in `06-REQUESTS.md` addressed to Obi, and append a `@Obi` line in the log. Keep building against the proposed shape with a local type.
- Need a **shared component change** (DataTable prop, new kit component): same, addressed to Amara. Do not fork the component into your folder.
- Need a **package** or **shadcn primitive**: request addressed to `@main`.
- Need a **decision** (product behaviour, copy, whether a page needs X): message `main`. Do not guess silently on things the product owner would care about; do decide small things yourself and note them in your report.

## 7. Merging from main

The supervisor merges finished branches into `main` in batches and announces them. When told to, or when you need something announced: `git fetch` is not needed (same repo) — run `git merge main` inside your worktree, resolve any conflict (there should be none if ownership was respected), then `pnpm install` if the lockfile changed and re-run typecheck. Do this at least whenever Obi's or Amara's batches land, and once more right before your final report.

## 8. Things that will get your work sent back

Raw `<div>` tables or hand-rolled inputs where a primitive exists · `Dialog` used for a destructive confirm · sonner or `alert()` for notifications · service-role client in page code · secrets anywhere near the database or the UI · a mutation without an `audit_log` row · a page without loading/empty/error states · a screenshot you did not look at · editing a frozen file · `any` used to silence a type error · commits on `main`.
