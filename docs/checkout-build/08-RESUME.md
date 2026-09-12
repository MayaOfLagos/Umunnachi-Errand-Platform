# Checkout build — resume

If this build is interrupted, start here.

1. `git -C "C:/Users/DELL/errand_app" worktree list` — who has a workspace.
2. `04-BOARD.md` — status, and **which migrations have been pushed**.
3. `reports/` — each agent's running report is the real state of their slice.
4. `05-REQUESTS.md` — anything open may be blocking somebody.
5. `06-FINDINGS.md` — discovered but not acted on.

## Ground truth over notes

```bash
npx supabase migration list --linked      # what is actually applied
git -C "C:/Users/DELL/errand_app" log --oneline -15
```

A migration that has been pushed **cannot be edited** — write a new one.

## Merge protocol

Supervisor only, `--no-ff`, after reading the report and re-running the acceptance criteria. Merge a migration as soon as it is applied, ahead of the rest of the slice, so `main` and the database never disagree.
