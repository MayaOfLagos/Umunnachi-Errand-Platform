# Marketing build — working rules

You are building public pages onto a system that already exists. Read, in this
order, before touching anything: `00-BRIEF.md`, `01-DESIGN.md`,
`docs/customer-build/01-DESIGN.md` (the parent system), then your task file in
`02-TASKS.md`.

## Where you work

One worktree, one branch, one port — named in `02-TASKS.md`. Never `cd` into
the main checkout. `pnpm install` once in your worktree; then
`pnpm --filter marketing exec next start -p <your port>` (build first — the
marketing app has no screenshot harness against dev; screenshots run against
the production build).

## What is frozen

- **The system.** `app/layout.tsx`, `tailwind.config.ts`, `globals.css`,
  header/footer, `apply-links.ts`, `settings.ts`. If your screen needs a change
  there, write it in `05-REQUESTS.md` with the reason and carry on; the
  supervisor answers within the hour. A local workaround is fine only if it is
  a class on your own element.
- **The data layer.** No migrations, no RPC or view changes, no new queries.
  Every screen reads `admin_settings_public` + `vendor_terms()` as Phase 0
  wires them. A screen that needs data it does not have is a finding, not a
  query.
- **Copy rules.** English only (F46). No new Igbo. No fee/commission/reward
  figure that is not the setting answering at render time.

## How it has to look

`01-DESIGN.md` is the contract. The short version:

- Mobile first, 360px first.
- Type scale tokens only. Sora on titles/prices/names (`font-display`), Manrope
  everywhere else.
- One loud thing per screen. Orange = order action; emerald = WhatsApp apply.
  Never both competing.
- White on cream with a hairline (`border border-ink/5`). `shadow-soft` only
  on inputs/stuck header; `shadow-float` only on things that float.
- No emoji. Lucide only. No shadcn in this app.
- Every route has a `loading.tsx` that is the page in skeleton.
- New named `text-*` utilities go in the `extendTailwindMerge` list in
  `packages/ui` or `cn()` eats them silently.

## Tooling traps (read before you lose an hour)

- **Bash heredocs die on arrows/emoji** — use the Write tool for file creation
  (memory: windows-shell-traps).
- **Backslashes collapse once** in the Bash tool (NUL-byte trap) — `MSYS_NO_PATHCONV=1`
  on every grep/screenshot command; never a bare `/` path.
- **The Naira glyph** needs `latin-ext` in `next/font` subsets, or ₦ silently
  falls back (runner-build trap). Phase 0 loads it; if you touch the layout,
  re-check the specimen.
- **`errand.ng` is not owned** (F49). Never type it into `src/` — not in links,
  not in copy, not in comments that could become copy. The order action points
  at the customer app origin.

## Commits and reporting

- Small commits on your branch, message in the house voice (what changed and
  why, in prose, no bullet soup). End every commit with the two attribution
  lines your prompt gives you. Never push. Never merge — the supervisor
  merges `--no-ff`.
- Anything you notice outside your task: one dated entry under your phase's
  heading in `04-FINDINGS.md`.
- When done: your final message lists every file, every gate with its
  result, the screenshot folder, and anything you left undone with the reason.
