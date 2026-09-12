# Checkout build — working guidelines

## Your workspace

You work in a git worktree of your own. Never in the main checkout.

```
C:\Users\DELL\errand_app-wt\<your-name>     branch: checkout/<your-name>
```

Absolute paths, always — this is Windows and relative paths across worktrees bite.

```bash
git -C "C:/Users/DELL/errand_app" worktree add "C:/Users/DELL/errand_app-wt/<name>" -b checkout/<name> main
```

Commit often, in small logical commits with real messages. **Never merge to `main` yourself.** The supervisor merges, with `--no-ff`, after reviewing your slice. Never rebase another agent's branch, never force-push.

## The one dev server rule

Ports 3000–3004 belong to the human. **Do not start a dev server on them.** If you need to render something, use a spare port (`pnpm --filter runner-pwa dev -- -p 39xx`) and stop it when you are done. Port 3000 is the user's own MCP server — leave it entirely alone.

## The database is shared and live

There is **one hosted Supabase project** and every agent is pointed at it. This is not a local Docker stack you can reset.

- `supabase db push --linked` applies migrations. Applying yours affects everyone.
- **Announce in `04-BOARD.md` before you push a migration**, and again after.
- **The moment your migration is applied, say so loudly in `04-BOARD.md` and in your report, even if the rest of your slice is unfinished.** `main` must contain every migration that is applied to the shared database, or the next agent's `db push` refuses on a local/remote mismatch. The supervisor merges your migration ahead of the rest of your slice to keep that true — so a push you have not announced blocks everybody behind you.
- **Before you push, merge `main` into your branch.** Someone has almost certainly landed since you branched.
- Never `db reset`. Never drop a table another agent owns. Never edit a migration that has already been pushed — write a new one inside your own file if it has not been pushed yet, or raise a request if it has.
- `pnpm db:seed:demo` is idempotent. Extend it for your slice's data rather than writing one-off inserts.

## Talking to each other

You are not working alone and you are expected to coordinate.

| File | What goes in it |
| --- | --- |
| `04-BOARD.md` | Your current status, one line, kept current. Migration push announcements. |
| `07-LOG.md` | Decisions worth remembering, with the reasoning. Append-only, sign your entries. |
| `05-REQUESTS.md` | Anything you need from another agent's territory. Tag them by name. Check it before each work session and answer anything addressed to you. |
| `06-FINDINGS.md` | **Anything you discover that is not your job.** |
| `reports/<name>.md` | Your running report. The supervisor reads this before merging. |

**`06-FINDINGS.md` matters and is not optional.** The platform owner asked for it specifically. Write down:

- a bug you noticed in code you were not sent to fix
- an improvement you made that nobody asked for, and why
- an idea about the product that occurred to you while reading the code
- something in the contract that is wrong, dangerous or will not work
- something another agent is about to get wrong

Format: `### [your-name] <one-line title>` then what you saw, where (`file:line`), and what you would do. **Do not fix things outside your slice** — write them down and keep moving. The one exception is a change so small and so obviously correct that describing it takes longer than doing it; make it, and log it anyway.

If something blocks you, put it in `05-REQUESTS.md`, tell the supervisor, and **work on another part of your slice rather than waiting.** Never sit idle, and never invent a workaround that contradicts the contract.

## Correctness rules for a ordering path

These are not style preferences.

1. **One transaction.** Anything that moves money in more than one place happens in a single transaction. If part fails, all of it fails.
2. **Idempotency keys on every money row**, using the exact strings in the the contract. A retried settlement must be a no-op, not a double credit.
3. **Integer kobo.** Never a float in a money path. `round()` on percentages, and round **once**, at the point the money is written.
4. **Never trust a client-supplied id** for whose money is moving. Resolve the actor from the JWT.
5. **`order_settlement_check` runs inside settlement.** If your change makes it fail, your change is wrong. Do not weaken it, do not move it outside the transaction, do not wrap it in an exception handler.
6. **Read the function before you change it.** Two agents have been wrong about existing billing behaviour this month by assuming.

## A dry run proves arithmetic, not access

`supabase db query --linked` **connects as a superuser.** Every `revoke` is a no-op against it, RLS is bypassed, and `auth.uid()` is null — so every `has_role(auth.uid(), 'admin')` guard takes its *internal* branch, the one written for cron. A dry run exercises exactly one caller, an omnipotent one with no JWT, and stays green while every statement about privilege goes untested.

In the money build, an agent proved a migration correct three times this way and could not have caught either of the two defects in it: an admin lockout and a superuser-only view. Another agent found both with a role-switch probe.

So for anything touching grants, RLS or a `has_role` guard:

- Assert under `set local role authenticated` with a real uid in `request.jwt.claims`, for **each** role that should and should not have access. The money build's dispatch assertions and grant probe are the pattern.
- Run `scripts/qa/view-execute-privileges.sql` before any push that adds or changes a view. **A Postgres view does not launder function `EXECUTE`** — a view granted to `authenticated` over a correctly-revoked `foo__internal()` is readable by nobody but a superuser. That trap bit this build four times in one day.
- Never fix it by granting `execute` on the internal to `authenticated`. That turns a lockout into a disclosure. Use an admin- or self-gated `security definer` wrapper, and remember `security definer` changes the database role, not the JWT — so the wrapper still needs its own guard.

## Verify before you hand over

Typecheck passing is not evidence that a page renders. For any UI:

- Screenshot at **360px** — not 390 — and look at it. Playwright on a spare port.
- Then 320px and 430px.
- Put the screenshots in `reports/` and reference them in your report.

For any money path, before you report done:

- Run the flow end to end against real seeded data and paste the resulting ledger rows into your report.
- Run it **twice** and show that the second run changed nothing.
- Show `order_settlement_check` passing on the order you just settled.

## Definition of done

The checklist in `00-BRIEF.md`. Every box, honestly. If something is not done, say so in your report and say why — an accurate partial hand-over is worth far more than an optimistic complete one, and the supervisor will find the gap anyway.
