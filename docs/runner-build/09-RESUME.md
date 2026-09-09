# Resume — runner build

If a session was cut short (quota, memory, a crash), read this before doing
anything else. The supervisor keeps it current.

## State of play

_Nothing yet — the build has not started._

## On resume, in order

1. `cd` to your own worktree (see `02-GUIDELINES.md` §1). Never the supervisor's checkout.
2. Read `06-LOG.md` from your last entry to the bottom — things moved while you were gone.
3. Check `07-REQUESTS.md` for answers addressed to you.
4. `git status` in your worktree. Uncommitted work from before the cut is normal; commit it before continuing.
5. `git merge main` if the log says main has moved.
6. Pick up from your board row in `05-BOARD.md`.
7. Log that you are back: `[HH:MM] [You] @main resumed — continuing <what>.`

## Standing reminders

- One dev server at a time, on your own port, stopped when you are done screenshotting.
- `pnpm exec prettier`, never `npx prettier`.
- Never merge into main yourself.
