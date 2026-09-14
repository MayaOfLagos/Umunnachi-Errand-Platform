# Customer rebuild — tasks

Phases 0 and 1 were the supervisor's; Phases 2, 3 and 4 were one agent each
once the system was frozen and home merged; Phase 5 fell to the supervisor
when the machine could not hold a fourth dev server. The briefs are in
`03-TASKS/`. A task is done when its gate passes, not when it compiles.
Every phase is done as of 2026-09-14.

## Phase 0 — the system — DONE 2026-09-14

All eight tasks landed with Phase 1 in one commit. Font gate: Sora and Manrope
resolve on `/login` (`.qa/customer/login-390-nosession.png`), and ọ/ị/ụ/₦ are
real glyphs. Harness: `scripts/qa/customer-shots.mjs`.

| # | Task | Gate |
|---|---|---|
| 0.1 | `next/font/google`: Sora + Manrope in `app/layout.tsx`, `--font-display` / `--font-body`, wired into `tailwind.config.ts`; drop the dead `font-family` line in `globals.css` | Specimen page renders `Afọ · Nkwọ · Ọsọ · ₦12,400` in both faces; screenshot in `.qa/` |
| 0.2 | Type scale + `caption` utility in `tailwind.config.ts` | Used by 0.4–0.6, no ad-hoc `text-[11px]` left in new files |
| 0.3 | Primitives: `Stage` (tinted media area with icon/logo/cover branches), `Pill`, `IconTile`, `GridSkeleton` in `components/ui/` | Each has one story-like usage in the home skeleton |
| 0.4 | `components/layout/top-bar.tsx` rebuilt per design; sticky search row | 360/390 screenshots; sticks on scroll; hidden on deep-flow prefixes |
| 0.5 | `components/layout/bottom-nav.tsx` rebuilt: five slots, centre errand action, Orders live dot in Suspense | Screenshots; nav never blocks on the order read (check the RSC stream) |
| 0.6 | Layout padding and `CartBar` offset clear the taller nav | Cart bar visible above nav with an item in the cart, 360 |
| 0.7 | `vendor-card.tsx` rewritten to the grid card; `VendorCardSkeleton` matches | Renders `tags`, `logoUrl` branch, featured/today/closed states |
| 0.8 | `product-card.tsx` new; `MenuItemRow` restyled | Stepper swaps in place at `qty > 0`; `canOrder=false` state |

## Phase 1 — home — DONE 2026-09-14

Home is 1,642px at 360 (was 8,016). Both primary actions above the fold.
No stall renders twice; no emoji in `src/`. `?market=` honoured by search.
See `05-FINDINGS.md` for what the build turned up.

| # | Task | Gate |
|---|---|---|
| 1.1 | `(shop)/page.tsx` rebuilt in the order in 01-DESIGN §Home | Under 2,000px at 360; both primary actions above the fold at 360×780 |
| 1.2 | `active-order-banner.tsx` → white card with orange rail + progress | Both live and unpaid states screenshot |
| 1.3 | Primary errand card (new `errand-card.tsx`) | The only orange block on the screen |
| 1.4 | Category row (fixed height, no clipping) | 360 screenshot, all four labels whole |
| 1.5 | Market strip (`market-strip.tsx`) → `/search?market=` | Today's chip lit on a market day; search honours the param |
| 1.6 | "Open now" grid, featured pinned, closed count expander | No stall renders twice |
| 1.7 | Diaspora strip, flags → text pill | `grep -rn` for emoji in `src/` returns nothing |
| 1.8 | `(shop)/loading.tsx` matches the new layout | Side-by-side screenshot, no shift |
| 1.9 | Desktop right rail restyled | 1280 screenshot |

## Phase 2 — browse — DONE 2026-09-14 (agent, merged `3d0ab15`)

28/28 harness rows. Found that `overflow-x-hidden` on `<main>` made it a
scroll container; `main` clips now and the section chips are one `sticky`.

## Phase 3 — cart and checkout — DONE 2026-09-14 (agent, merged `aa8d2db`)

12/12 harness rows; `loop-end-to-end.mjs` passed against the final tree
(E14563, settlement drift 0 kobo). No tip control exists at checkout to
restyle — `tip_kobo` is hardcoded 0 — so that line was correctly not done.

## Phase 4 — orders — DONE 2026-09-14 (agent, merged `35a3d0b`)

22/22 harness rows across five order states. The timeline is the banner's
long form; the rail colour follows the stage. The list went 2,674px to
2,076px at 360.

## Phase 5 — wallet, profile, notifications — DONE 2026-09-14 (supervisor, `aa5f81f`)

Plus `/errand/new`, which no phase owned. The profile was a fixture whole;
it reads the viewer, their orders and their real referral code now.

## Verification harness (Phase 0, supervisor)

`scripts/qa/customer-shots.mjs`: signs in with a test OTP number, visits every
route in scope at 360, 390, 768 and 1280, writes `.qa/customer/<route>-<w>.png`,
asserts `document.documentElement.scrollWidth <= innerWidth`, and prints each
page's height at 360. Every phase's gate uses it.

## Findings

Anything an agent notices outside their task goes in `05-FINDINGS.md` — one
entry, dated, with the file. Not fixed in passing unless it is a one-line
change in a file they already own.
