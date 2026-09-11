# Money build — resume

If this build is interrupted, start here.

1. `git -C "C:/Users/DELL/errand_app" worktree list` — see who has a workspace.
2. `05-BOARD.md` — status per agent and, critically, **which migrations have been pushed**.
3. `reports/` — each agent's running report is the detailed state of their slice.
4. `07-REQUESTS.md` — anything open is blocking somebody.
5. `08-FINDINGS.md` — anything discovered but not acted on.

## Ground truth over notes

The hosted database is shared and live. Notes go stale; the schema does not.

```bash
npx supabase migration list --linked      # what has actually been applied
git -C "C:/Users/DELL/errand_app" log --oneline -15
```

A migration that has been pushed **cannot be edited** — write a new one.

## Merge protocol

Supervisor only, `--no-ff`, after reading the agent's report and re-running their acceptance criteria. Never merge a slice whose `order_settlement_check` is failing.
