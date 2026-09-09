# Chinelo — Ọsọ design system, app shell, PWA

**Model: opus.** You set the visual language for the whole app. Four people import what you build, so ship the kit early and log `@all` as each piece lands — an hour of yours saved is four hours saved downstream.

Worktree: `C:\Users\DELL\errand_app-wt\chinelo` · branch `runner/chinelo` · port 3402

**Read `01-DESIGN.md` in full before you write a line.** It is the specification, not a suggestion — the tokens, the type scale, the footer nav geometry, the one-loud-thing rule and the banned-aesthetics list are all binding.

## Order of work

**1 — Tailwind v4 migration.** `apps/runner-pwa` is on 3.4.19. Move it to 4.3.3, matching `apps/vendor-pwa` exactly: delete `tailwind.config.ts`, put the theme in `@theme` inside `globals.css`, swap `postcss.config.js` to `@tailwindcss/postcss`, drop `autoprefixer`. Verify the app still builds before going further — do not stack new work on an unverified migration.

**2 — Tokens and type.** All of `01-DESIGN.md` §3–5 as CSS variables, with the three-block theme pattern (bare `:root`, `prefers-color-scheme: dark` guarded as `:root:not([data-theme="light"])`, and `:root[data-theme="dark"]`). Barlow and Barlow Condensed via `next/font/google`, latin subset. `body` sets `background: var(--road)` explicitly.

**3 — The shell.** Root layout, `(runner)` layout, theme provider, `react-hot-toast` mounted bottom and clear of the nav, and the **footer nav** built exactly to §7: 64px plus safe-area, rounded top-left and top-right at 22px, **no top border** — separation is the shadow. Four tabs with lucide icons at 22px, active state in `--signal` with the 28px indicator bar on the tab's top edge, labels always visible.

**4 — The kit.** Everything in `03-CONTRACT.md` §6. Announce each export in the log as it lands; the others are blocked on these. Priority order: `Card`/`PageHeader`/`StatCard`/`PrimaryAction`, then `states.tsx` skeletons, then `ConfirmDrawer`, then `runnerAction()` and `RAISE_MESSAGES`.

**5 — PWA.** Manifest, maskable icons, and the service worker. **Copy the vendor worker's strategy exactly** — read `apps/vendor-pwa/public/sw.js` first; it is verified working. Never cache authenticated HTML or API responses: a rider's live delivery state must never come from a cache. Remember the two traps in `03-CONTRACT.md` §7 (`sw.js` out of the middleware matcher, `/offline` in `publicPaths`) — the middleware is frozen, so file a request for those two edits.

**6 — A `/kit` route** rendering every component with real props, dev-only. It is how the supervisor reviews your work in one pass, and how the others learn the kit without reading source.

## The bar

Your components are used one-handed, in sunlight, on a 360px phone. Concretely:

- Nothing below 13px. Inputs at 16px minimum or iOS zooms on focus.
- Tap targets 48px minimum, the primary action 64px.
- `StatCard` is **full width below `sm`, always** — build the constraint into the component so nobody can misuse it.
- Skeletons match real layouts block for block. Never a spinner.
- Both themes carry equal weight. Do not build light and then invert it.
- `prefers-reduced-motion` honoured on every animation.
- Motion budget is §10 and nothing more.

## Done means

`/kit` renders every export at 360, 390 and 1440 in both themes with no horizontal scroll and no console errors. The service worker registers in a production build and serves the offline screen with the network cut — verify it, do not assume it. Quality gate green. Report at `docs/runner-build/reports/Chinelo.md`.
