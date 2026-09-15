# Fix-first build — working rules

Read `00-BRIEF.md`, `01-CONTRACT.md`, your task file in `03-TASKS/`, and the
plan section for each of your items. Then these, which apply unchanged:

- `docs/care-build/02-GUIDELINES.md` — database rules that have bitten this
  project, the machine's limits, reporting.
- `docs/money-build/03-GUIDELINES.md` — correctness rules for a money system,
  and "a dry run proves arithmetic, not access".
- `docs/customer-build/04-GUIDELINES.md` and `05-FINDINGS.md` tooling section —
  for any UI, and for the Windows shell traps.

## Worktrees, branches, ports, migrations

| Agent     | Worktree                                    | Branch          | Ports                    | Migrations             |
| --------- | ------------------------------------------- | --------------- | ------------------------ | ---------------------- |
| Lifecycle | `C:\Users\DELL\errand_app-wt\fix-lifecycle` | `fix/lifecycle` | 3051 admin, 3052 vendor  | `20260915000010`–`019` |
| Money     | `C:\Users\DELL\errand_app-wt\fix-money`     | `fix/money`     | 3053 vendor              | `20260915000020`–`029` |
| Apps      | `C:\Users\DELL\errand_app-wt\fix-apps`      | `fix/apps`      | 3054 vendor, 3055 runner | none                   |

Never touch another worktree or the main checkout. Never push to a git remote.
Never merge into `main`; the supervisor does, `--no-ff`.

## Two agents push migrations to one database

Lifecycle and Money work at the same time against the same hosted project.

1. Before every `supabase db push --linked`, run
   `supabase migration list --linked`.
2. If the remote has a version you do not have locally, it is the other agent's.
   Bring the file in **byte-for-byte**:
   `git checkout fix/<other> -- supabase/migrations/<that file>`, commit it alone
   as `bring in <file>, applied by <other>`, then push yours. Identical content on
   both branches merges cleanly. Never run `migration repair`.
3. Never edit a migration once it is applied. Write the next number.
4. `pnpm db:types` after every push, and commit the regenerated
   `packages/db-types/src/database.ts` with the migration. Both branches will
   regenerate it; the supervisor regenerates it on `main` after merging.

## Functions both agents might touch

Only Money edits `vendor_respond_to_order`, `orders_auto_decline_stale`,
`admin__refund_to_wallet`, `admin_refund_order`, `admin_resolve_dispute`,
`admin_manual_refund`, `runner_confirm_delivery`, `settle__*`,
`vendor_billing_resolve`. Only Lifecycle edits `admin_create_vendor`,
`admin_set_vendor_status`, `admin_review_kyc`, `vendor_set_open`,
`admin_verify_vendor`, `admin_runner_kyc_queue`, the `vendor-media` bucket and
`scripts/seed-demo.mjs`. If you need to change the other's function, write it in
`05-REQUESTS.md`.

`runner_confirm_delivery` is large. Edit it only by extracting the live
definition with `pg_get_functiondef`, asserting each anchor occurs exactly once,
inserting, and asserting the result — the pattern in
`20260915000001_refund_is_a_ledger_row.sql`.

## Session limit

The account's session limit has already stopped two builds mid-run. Commit
working state at every green step, with a message that says what is proven and
what is not. An agent restarted from your branch should be able to continue from
your last commit and your report.

## Commits

End every commit message with:

```
Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UXbdcr5Uzio4KDdbox1cSp
```
