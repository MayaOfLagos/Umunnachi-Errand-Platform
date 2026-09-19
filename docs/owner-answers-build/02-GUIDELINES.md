# Owner-answers build — guidelines

## Ownership

| Area                                                             | Owner             |
| ---------------------------------------------------------------- | ----------------- |
| Refund paths, wallet RPCs, `platform_ledger` sources, rate check | Refunds           |
| Migrations `20260919000020`–`029`                                | Refunds           |
| Dispatch, plans and features, pricing functions, the expiry job  | Plans-Guards      |
| Migrations `20260919000030`–`049`                                | Plans-Guards      |
| `key-meta.ts` entries for your own new keys                      | whoever adds them |
| Every app screen                                                 | Apps (wave B)     |
| `main`, merges, the seed                                         | supervisor        |

Need something outside your area: write it in `05-REQUESTS.md` and keep working
against what is there today. Never edit the other agent's migrations, and never
merge anything yourself.

## The database is shared and live

There is one hosted Supabase project and both of you write to it.

- `supabase db push --linked`, and `--include-all` when your local files are out
  of order. **Never `migration repair`.**
- When the other agent's migration lands before yours, bring their file into
  your worktree byte-for-byte before pushing — never rewrite it.
- `pnpm db:types` after every push.
- A migration is forward-only and idempotent where it can be
  (`on conflict do nothing`, `create or replace`).

## Money rules, unchanged from the last four builds

- Integer kobo everywhere. No floats, no rounding at the edges.
- One transaction: a refund, its ledger row and its settlement check either all
  happen or none do.
- Every credit and debit carries an idempotency key. Reuse the existing shapes
  (`cancel-vendor:<order_id>`, `cancel-runner:<order_id>`) and say in your report
  what any new key looks like.
- **Extract and assert.** Prove a function does what you claim with
  `pg_get_functiondef`, not by reading the file you just wrote.
- **A dry run proves arithmetic, not access.** Every refusal is proved over REST
  as the real actor with their own JWT.
- A refund never exceeds what was actually paid, minus what has already been
  refunded. Goodwill is a separate wallet adjustment.

## Traps already paid for — do not rediscover them

- `db push` cannot parse a backslash-escaped quote inside `E''`. Double the
  quote instead.
- An admin clears a setting by sending `""`, never a JSON null: PostgREST turns
  a JSON null into SQL NULL and `admin_update_setting` refuses it.
- A width check must compare `documentElement.scrollWidth` with **the viewport
  you set**, never `window.innerWidth` — under mobile emulation the window grows
  to fit, so that check can never fail.
- A `'use server'` module may export only async functions. `tsc` and `next lint`
  are both clean when it does not; a screenshot is what catches it.
- The dark circle at the bottom-left of a mobile screenshot is the Next.js dev
  indicator, not the app.
- Prettier runs in the pre-commit hook. Never skip hooks (`--no-verify`,
  `core.hooksPath`), and never commit with formatting the hook would change.

## House rules

- **Opus only.** Do not spawn agents on another model.
- **One dev server at a time**, on your own port, started only while you are
  screenshotting, then stopped.
- shadcn is admin-only. Every modal on a PWA is a drawer.
- No emoji, no cheap icon filler.
- Keep the Igbo copy that exists; write no new Igbo (the proof-reader is not
  named yet — owner answer F48).
- A setting the admin can change never has a hard-coded fallback behind it: a 0
  or an empty value the admin chose is the answer, not a reason to guess.
- Short page descriptions with the longer explanation behind an InfoHint, and a
  `loading.tsx` skeleton for any route you add.

## Reporting

`04-FINDINGS.md` for anything true about the system that outlives this build;
`05-REQUESTS.md` for anything you need from the other agent or the supervisor;
`reports/<agent>.md` for what you built, how you proved it, and the gates you
ran with their output. Report what failed as plainly as what passed.
