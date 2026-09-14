# Care build — working rules

Read `00-BRIEF.md`, `01-CONTRACT.md`, then your task file in `03-TASKS/`.
The customer rebuild's rules apply unchanged to UI work:
`docs/customer-build/04-GUIDELINES.md` (frozen files, the type scale, one
loud thing, drawers, gates) and its `05-FINDINGS.md` tooling section (the
shell traps, the credential-rotation rule, the hourly session expiry).
For database work, the money build's rules apply:
`docs/money-build/03-GUIDELINES.md`.

## Worktrees, branches, ports, customers

| Agent           | Worktree                                         | Branch               | Port                         | Demo customer                                                               |
| --------------- | ------------------------------------------------ | -------------------- | ---------------------------- | --------------------------------------------------------------------------- |
| DB              | `C:\Users\DELL\errand_app-wt\care-db`            | `care/db`            | 3041                         | `--who 4` (Tochukwu Anyanwu)                                                |
| Customer        | `C:\Users\DELL\errand_app-wt\care-customer`      | `care/customer`      | 3042                         | `--who 5` (Chinedu Mbah)                                                    |
| Vendor + runner | `C:\Users\DELL\errand_app-wt\care-vendor-runner` | `care/vendor-runner` | 3043 (vendor), 3044 (runner) | vendor/runner logins via `scripts/qa/vendor-login.mjs` / `runner-login.mjs` |

Never sign in as a customer another agent owns; the login script rotates
passwords between worktrees. Never touch another worktree or the main
checkout. Never push. Never merge into `main` — the supervisor does, `--no-ff`.

## This machine

16 GB, and it has already killed jobs for memory this week. One dev server
per agent, stopped the moment you are done with it. No `next build` in an
agent worktree — typecheck is your compile gate; the supervisor builds on
`main`. One Playwright browser at a time.

## Database rules that have bitten this project

- Numbering: `20260915000NNN`, NNN from 001 up, and **check
  `supabase migration list --linked` before you pick a number** — a version
  already applied by someone else is silently skipped by `db push` and
  reported as success.
- Push with `supabase db push --linked`, then `pnpm db:types`, and commit the
  migration with the code in the same commit. Run
  `node scripts/qa/prepush-migration-guard.mjs` before you report done.
- Adding a parameter to an existing function creates an **overload**, not a
  replacement. Drop the old signature explicitly.
- A view does not launder function `execute`. Grant on the function.
- A column-level `revoke` does nothing against a table-wide grant.
- Extract-and-insert, never retype, when you must add one line to a large
  existing function (`runner_confirm_delivery`). The errand reimbursement
  migration shows the pattern.
- Prove every refusal as the real actor. `scripts/qa/loop-end-to-end.mjs`
  shows how to act as a customer, a vendor and a rider through the REST API
  with their own JWTs.

## Frozen

Everything the customer build froze, plus: the settlement seams
(`settle__*`) except the one new `settle__referral`; `order_settlement_check`;
`admin_resolve_dispute`; `customer_tip_order`; `runner_confirm_delivery`
beyond the single inserted `perform`.

## Reporting

Findings → `04-FINDINGS.md` under your agent's heading, dated. Requests to
change anything frozen → `05-REQUESTS.md`, answered by the supervisor within
the hour. Your final message lists every file, every gate with its numbers,
the screenshot folder, and anything left undone with the reason. Commits end
with the two attribution lines your prompt gives you.
