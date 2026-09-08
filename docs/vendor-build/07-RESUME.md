# Outage & resume — vendor build

The protocol is the admin one ([docs/agents/07-RESUME.md](../agents/07-RESUME.md)): kill orphan servers on 3200–3205 and 3103; checkpoint-commit every worktree (`[<Name>] WIP checkpoint by supervisor …`); update the table below; resume by SendMessage to the original agent, else spawn a replacement with the inheriting preamble; announce on `05-LOG.md`. Agents commit WIP every 20–30 minutes and keep their board row precise.

## Current state (supervisor maintains)

| Agent  | Branch head | Committed so far | Next step |
| ------ | ----------- | ---------------- | --------- |
| Obi    | —           | —                | wave 1    |
| Amara  | —           | —                | wave 1    |
| Tobi   | —           | —                | wave 2    |
| Nkem   | —           | —                | wave 2    |
| Femi   | —           | —                | wave 3    |
| Zara   | —           | —                | wave 3    |
| Adaeze | —           | —                | wave 3    |

**Outage 1 (limit hit ~11:50 on 2026-09-07, reset 12:30; resumed 19:12).** Checkpoints: Obi `7c8e154` (batch-1 migration `20260908000001_vendor_foundation.sql` pushed to the hosted DB; types not yet regenerated; smoke test pending), Amara `97caa06` (Tailwind v4 + shadcn primitives in `apps/vendor-pwa`; `lib`, tokens, shell and kit still to do). Both resumed by SendMessage with their context intact.

**Outage 2 (limit hit ~19:35 on 2026-09-07, reset 00:10; resumed 02:25 on 09-08).** Checkpoints: Obi `483cd59` — batch 1 already merged to main as `1551044`; `20260908000004_vendor_kyc_billing.sql` written but **not applied** (verified: none of its tables exist on the hosted DB), so the resume step is to push it. Amara `7e709db` — 4 commits ahead of main, `lib/` complete (actions, edge, entitlements, rpc, status, market-day, preferences, table-search-params, vendor context), `components/{ui,ahia}` started; resume at matching the shim to the generated shapes, then tokens/shell/kit/login/QA harness.
