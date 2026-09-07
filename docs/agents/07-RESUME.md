# Outage & resume protocol

The account's session limit (a rolling usage window) and this machine's 16 GB of RAM both kill agents mid-task. This file makes every restart mechanical. It is the first thing a resumed or replacement agent reads after the guidelines.

## When agents die (supervisor checklist, in order)

1. **Kill orphaned dev servers** on ports 3101–3107 and 3199 (`taskkill /PID <pid> /T /F` on the `next dev` process trees; never port 3003).
2. **Checkpoint every worktree** that has changes: `git add -A && git commit -m "[<Name>] WIP checkpoint by supervisor at HH:MM (session limit hit; resume from here)"`. `.gitignore` keeps `node_modules`, `.next*`, `.qa` and `.env.local` out.
3. **Update the state table below** with each branch head, what is committed, and the exact next step.
4. **After the reset time**, resume in priority order under the concurrency cap (two agents at a time): first try `SendMessage` to the original agent (its context is intact — say "your WIP was checkpoint-committed as <sha>; continue from the state table in 07-RESUME.md"); if it cannot be resumed, spawn a fresh agent with the "CONTEXT YOU ARE INHERITING" preamble pointing at this file and its task file.
5. **Announce** on `05-LOG.md`: `@all RESUMED: <who>, <from where>`.

## Rules that make a restart cheap (every agent)

- **Commit WIP at least every 20–30 minutes** and whenever a unit typechecks: `[<Name>] wip: <what>`. A dead agent with uncommitted work costs the whole team time.
- **Keep your board row's "Current step" precise enough that a stranger could continue** — name the file and the next concrete action, not "building".
- **Keep your report's Status section current** (what works, what is half-done, what you decided alone).
- **Stop your dev server whenever you are not screenshotting.** A running server is a memory cost and, when you die, an orphan.
- **Read this file's state table before doing anything** when you are resumed or spawned as a replacement.

## Current state (supervisor maintains; last update 15:58 on 2026-09-06)

**2026-09-07 05:55 — Main is at `ce50cf4`.** Done and merged: Obi, Amara, Chidi (`d3a725c`), Ifeoma (`e0324a3`), Emeka (`0ca5fe7`), Adaeze (`2f069d3`), Ngozi (`ce50cf4`). Running: **Okoro** only (orders, order detail, orders-all, dispatch; branch `agent/okoro`, started 05:19 on the middle model). After Okoro: final integration by the supervisor (root typecheck, lint, `next build`, reseed, Chrome visual pass, fixes, commit). Rows below are historical.

Earlier state (kept for the record): main was at `b3a001b` after Chidi's first two pages and Ifeoma's scaffold were merged at 19:40 on 2026-09-06 outside the supervisor flow (by the product owner, to look at progress), verified clean. Every agent must `git merge main` in its worktree and `pnpm install` (lockfile changed since af42b14) before continuing.

**Outage 3** (~17:40, reset 20:50): Chidi checkpointed as `6aae1ff` (audit-log + notifications done; announcements + referrals next), Ifeoma at her own `b533f27` (settings tabs, editor dialog, schemas, key-meta, feature-flags scaffold committed; next: wire actions, pending approvals, dual-approval demo, feature flags, screenshots). Both resumed 02:40 on 2026-09-07.

| Agent | Branch head | Committed so far | Next step |
|---|---|---|---|
| **Obi** | `7f27210` (WIP checkpoint) | Batches 1 + 2 merged. WIP: `scripts/seed-demo.mjs` rewritten (+1046 lines) and `20260907000003_ledger_append_only.sql` (90 lines; should also carry the `audit_log` admin insert policy from R-Amara-2 — verify). | Finish 0003, `db push`, `pnpm db:types`, announce `@all SEED RESET in 5 minutes`, run the seed `--reset`, verify counts against the contract targets, commit, log `@main MERGE: Obi batch 3`. |
| **Amara** | `185b85c` (WIP checkpoint) | Kit batch 1 merged. WIP: polish edits to `data-table.tsx`, `data-table-faceted-filter.tsx`, `data-table-pagination.tsx`, `responsive-dialog.tsx`, `table-search-params.ts` (mid-edit; typecheck state unknown). | Merge main + `pnpm install`, typecheck, finish the polish, then batch 2: `relative-time`, `money`, `detail-list`, `user-chip`, `copy-button`, `csv-export` + `lib/csv.ts`, `date-range-picker`, `json-viewer` (diff mode), `icon.svg`/`manifest.ts`/`robots.ts`. **Chidi already wrote local `user-chip`, `json-diff`, `date-range-filter`, `markdown-preview` under `components/growth/`** — look at them; lift the good ones into the kit so his become thin re-exports or go away. Re-shoot `/kit`, stop the server, commit, announce. |
| **Chidi** (light model) | `61e8264` (WIP checkpoint) | `audit-log/_lib/queries.ts` and four `components/growth/*` helpers. | Merge main + `pnpm install`, typecheck, build `/audit-log` page + row Sheet on the kit, then `/notifications`, `/announcements`, `/referrals` per the task file. When Amara's batch 2 lands, swap your local helpers for the kit versions. |
| Okoro (middle model) | `af42b14` | Nothing; contract + R-Okoro-1/2 filed and answered. | Fresh spawn: merge main, install, typecheck, then the task file. |
| Adaeze (light model) | `af42b14` | Nothing; contract + R-1 filed and answered. | Fresh spawn, same. |
| Emeka (light model) | `af42b14` | Nothing; contract refined. | Fresh spawn, same. |
| Ngozi (middle model) | `af42b14` | Nothing. Note in the log: re-approving a failed payout does not re-reserve funds. | Fresh spawn, same. |
| Ifeoma (middle model) | `af42b14` | Nothing; contract + R-Ifeoma-1 filed and answered. | Fresh spawn, same. |

Start order after Obi and Amara finish: Chidi (in flight) → Ifeoma → Emeka → Adaeze → Ngozi → Okoro, two at a time.
