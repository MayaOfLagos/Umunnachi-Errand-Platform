# Customer rebuild — working rules for Phases 2–5

You are restyling screens onto a system that already exists. Read, in this
order, before touching anything: `00-BRIEF.md`, `01-DESIGN.md`,
`05-FINDINGS.md` (the tooling traps at the bottom will cost you an hour each
if you skip them), then your own task file in `03-TASKS/`.

## Where you work

One worktree, one branch, one port — named in your task file. Never `cd`
into the main checkout. `pnpm install` once in your worktree; then
`pnpm --filter customer-pwa exec next dev -p <your port>`.

Sign in for screenshots with
`node scripts/qa/customer-login.mjs --base http://localhost:<port>`; it
writes `.qa/customer-state.json` inside your worktree. Add `--who <name>` for
a particular seeded customer (`--list` shows them).

## What is frozen

- **The system.** `components/ui/*`, `vendor-card.tsx`, `product-card.tsx`,
  `layout/*`, `(customer)/layout.tsx`, `tailwind.config.ts`, `globals.css`.
  If your screen needs a change there, write it in `06-REQUESTS.md` with the
  reason and carry on; the supervisor answers within the hour. A local
  workaround is fine only if it is a class on your own element.
- **The data layer.** No migrations, no RPC or view changes, no new queries.
  Every screen reads what it reads today. A screen that needs data it does
  not have is a finding, not a query.
- **Behaviour.** Server actions, the cart store, the payment picker's logic,
  drawers' open/close semantics — restyle the surface, keep the wiring.

## How it has to look

`01-DESIGN.md` is the contract. The short version:

- Mobile first, 360px first. Grid for stalls and products, always.
- Type scale tokens only: `text-display-xl` … `text-caption`, `.eyebrow`.
  No `text-[13px]`. The fonts are Sora (display) and Manrope (body); use
  `font-display` on titles, prices and names.
- One loud thing per screen. Orange is the primary action and the live
  state. Nothing else is orange.
- White on cream with a hairline (`border border-ink/5`). `shadow-soft` only
  on inputs; `shadow-float` only on things that float.
- No emoji. Lucide only. No shadcn in this app. Every modal on mobile is
  `components/drawer.tsx`. Toasts are `components/ui/toast`. No
  `window.alert` / `confirm`.
- Keep the Igbo copy that exists. Do not add Igbo; do not remove it.
- Every route you touch has a `loading.tsx` that is the page in skeleton.

## Gates — a task is done when these pass, not when it compiles

1. `pnpm --filter customer-pwa exec tsc --noEmit -p tsconfig.json` clean.
2. `MSYS_NO_PATHCONV=1 node scripts/qa/customer-shots.mjs --base http://localhost:<port> --routes <yours> --widths 360,390,768,1280 --out docs/customer-build/reports/<phase>`
   — every row ✓ (no horizontal overflow, no console errors, not redirected to
   `/login`).
3. **Look at the screenshots.** Open them. A passing harness and an ugly
   screen is not done.
4. Your task file's own gates.

## Commits and reporting

- Small commits on your branch, message in the house voice (what changed and
  why, in prose, no bullet soup). End every commit with the two attribution
  lines your prompt gives you. Never push. Never merge — the supervisor
  merges `--no-ff`.
- Anything you notice outside your task: one dated entry under your phase's
  heading in `05-FINDINGS.md`. Fix it in passing only if it is a one-line
  change in a file you already own.
- When done: your final message lists every file, every gate with its
  result, the screenshot folder, and anything you left undone with the reason.
