# Marketing build — tasks

Phase 0 is the supervisor's (system, shell, home). Phases 1 and 2 fan out to
one agent each once the system is frozen and home is merged. A task is done
when its gate passes, not when it compiles. Every phase ends merged `--no-ff`
by the supervisor.

## Phase 0 — system + shell + home — SUPERVISOR

| #   | Task                                                                                                                                                                   | Gate                                                                                                             |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 0.1 | `next/font/google`: Sora + Manrope in `app/layout.tsx`, `--font-display` / `--font-body`, wired into `tailwind.config.ts`; drop the dead Poppins line in `globals.css` | Specimen page renders `Afọ · Nkwọ · Ọsọ · ₦12,400` in both faces; screenshot in `reports/phase-0`                |
| 0.2 | Type scale + colour tokens per 01-DESIGN (copy the customer tokens, add `diaspora` gradient); `tabular-nums` on prices                                                 | No `text-[13px]`-style ad-hoc sizes in new files; no `bg-slate-*`/`text-emerald-700` left in `src/`              |
| 0.3 | Header + footer + shared `apply-links.ts` (WhatsApp/tel builders with the missing-hides-action rule) + `settings.ts` reader                                            | Missing phone draws no `tel:` link; missing WhatsApp draws no apply button — proved by empty-setting screenshots |
| 0.4 | Home `/`: hero, 3-step how-it-works, villages + markets, platform-hours line, support contact                                                                          | 360/390/768/1280 screenshots; no horizontal overflow; no console errors                                          |
| 0.5 | `loading.tsx` for `/` matching the layout in skeleton                                                                                                                  | Side-by-side screenshot, no layout shift                                                                         |
| 0.6 | Grep gates on `src/`: no emoji, no `errand.ng`, no hard-coded fee/commission/reward/hour/phone                                                                         | Three greps, all empty, recorded in the report                                                                   |

## Phase 1 — diaspora + referrals — AGENT

Worktree `errand_app-wt/mkt-diaspora`, branch `mkt/diaspora`, port 3051.
Reads `vendor_terms()` for nothing; reads `features.diaspora_mode` and
`referral.*` from `admin_settings_public`.

| #   | Task                                                                                                                                                                          | Gate                                                                                  |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 1.1 | `/diaspora`: payer/recipient split (YOU PAY / RECIPIENT RECEIVES text pills, no flags), OTP handoff, WhatsApp receipt + tracking; hidden when `features.diaspora_mode` is off | Screenshots both states (flag on/off); 360 + 1280                                     |
| 1.2 | `/referrals`: rewards + qualifying order from settings, WhatsApp-share shape from the (16) mockup; hidden when the programme is off                                           | Reward figures change when the settings change — proved with two screenshots, not one |
| 1.3 | `loading.tsx` for both routes                                                                                                                                                 | Skeleton screenshots                                                                  |
| 1.4 | Phase grep gates (emoji, errand.ng, hard-coded numbers) over touched files                                                                                                    | Empty, recorded                                                                       |

## Phase 2 — stalls + riders — AGENT

Worktree `errand_app-wt/mkt-stalls`, branch `mkt/stalls`, port 3052. Starts
after Phase 0 merges (needs the shell + settings reader). May run in parallel
with Phase 1 — different files, no overlap.

| #   | Task                                                                                                                                                                                            | Gate                                                                                 |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 2.1 | `/stalls`: ₦0 activation from `pricing.vendor_activation_fee_kobo`, commission exactly as `vendor_terms()` answers (both states screenshotted), same-day payouts, WhatsApp apply + call support | Commission-visible and commission-hidden screenshots; no hard-coded percent anywhere |
| 2.2 | `/riders`: 100% tips, signup requirements, WhatsApp apply + call ops                                                                                                                            | 360 + 1280 screenshots                                                               |
| 2.3 | `loading.tsx` for both routes                                                                                                                                                                   | Skeleton screenshots                                                                 |
| 2.4 | Phase grep gates over touched files                                                                                                                                                             | Empty, recorded                                                                      |

## Gates every agent runs before reporting done

1. `pnpm --filter marketing exec tsc --noEmit -p tsconfig.json` clean.
2. `pnpm --filter marketing exec next build` clean (the marketing app has no
   dev-server harness; build + Playwright screenshots against `next start -p
<port>`).
3. Screenshots at 360, 390, 768, 1280 in `docs/marketing-build/reports/<phase>`;
   **look at them** — a passing harness and an ugly screen is not done.
4. `MSYS_NO_PATHCONV=1 grep -rn` for emoji, `errand.ng`, and hard-coded
   `₦[0-9]` / `%` / `+234` in `apps/marketing/src` — empty.
