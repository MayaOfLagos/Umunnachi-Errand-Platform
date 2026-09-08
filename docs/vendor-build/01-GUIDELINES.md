# Guidelines — vendor build (delta on the admin guidelines)

Everything in [docs/agents/01-GUIDELINES.md](../agents/01-GUIDELINES.md) applies: worktree discipline, never touching `main`, append-only log, board rows, requests, the quality bar, the outage rules, dev servers only while screenshotting. Read that file first, then this one. Paths below replace the admin ones.

## Places

- Repo root (supervisor's checkout, `main`): `C:\Users\DELL\errand_app`
- Coordination dir: `C:\Users\DELL\errand_app\docs\vendor-build\` — `04-BOARD.md`, `05-LOG.md`, `06-REQUESTS.md`, `07-RESUME.md`, `08-FINDINGS.md`, `reports/<Name>.md`
- Your worktree: `C:\Users\DELL\errand_app-wt\<name>` on branch `vendor/<name>`
- Log line: `echo "[$(date +%H:%M)] [<Name>] ..." >> "C:/Users/DELL/errand_app/docs/vendor-build/05-LOG.md"`
- Dev server (vendor app): `cd apps/vendor-pwa && pnpm exec next dev -p <port>`; admin app for Adaeze: `cd apps/admin-web && pnpm exec next dev -p 3103`
- QA harness: same scripts, but the vendor app signs in by phone OTP, not email. Amara builds `scripts/qa/vendor-login.mjs` in wave 1 (signs in a seeded demo vendor whose OTP is deterministic in dev — Obi documents how) and everyone uses it; until then, verify unauthenticated screens and component demos.

## Ownership (frozen unless you are the named owner)

| Path                                                                                                                                                                                                                                                                                                                                         | Owner                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `supabase/**`, `packages/db-types/**`, `scripts/seed-demo.mjs`                                                                                                                                                                                                                                                                               | **Obi**                                        |
| `apps/vendor-pwa/**` toolchain: `package.json`, `tailwind`/`postcss`/`components.json`, `src/app/globals.css`, `src/app/layout.tsx`, `src/components/ui/**`, `src/components/ahia/**`, `src/lib/**`, `src/hooks/**`, `src/app/(vendor)/layout.tsx`, `src/app/login/**`, `src/app/kit/**`, `src/middleware.ts`, `scripts/qa/vendor-login.mjs` | **Amara** (wave 1; afterwards request changes) |
| `apps/vendor-pwa/src/app/(vendor)/{page.tsx,orders/**}` and `src/components/orders/**`                                                                                                                                                                                                                                                       | **Tobi**                                       |
| `apps/vendor-pwa/src/app/(vendor)/{onboarding,settings,preferences,security,profile}/**` and `src/components/onboarding/**`                                                                                                                                                                                                                  | **Nkem**                                       |
| `apps/vendor-pwa/src/app/(vendor)/{wallet,payouts,billing}/**` and `src/components/money/**`, `src/lib/providers/paystack.ts` (vendor)                                                                                                                                                                                                       | **Femi**                                       |
| `apps/vendor-pwa/src/app/(vendor)/{menu,inventory,ratings}/**` and `src/components/catalog/**`                                                                                                                                                                                                                                               | **Zara**                                       |
| `apps/admin-web/src/app/(admin)/{plans,kyc,onboarding-config}/**`, the new tabs under `apps/admin-web/src/app/(admin)/vendors/[id]/**` (Account, Billing, KYC, Logs), `apps/admin-web/src/components/vendor-admin/**`                                                                                                                        | **Adaeze**                                     |
| `apps/admin-web/src/components/app-sidebar.tsx` (new nav entries), everything else                                                                                                                                                                                                                                                           | supervisor                                     |

Packages: **Amara may run `pnpm add` / `npx shadcn add` inside `apps/vendor-pwa` during wave 1** (she owns the toolchain migration). Nobody else installs anything; request it.

## Patterns that are new here

- **Server actions** use `vendorAction()` from `@/lib/actions` (Amara): resolves the signed-in vendor owner and their `vendor_id`, checks the entitlement named in `opts.feature` via `vendor_entitlements`, runs, writes `vendor_audit_log` when `opts.audit` is set, `revalidatePath`s, returns `{ ok, data | error }`. Every mutation goes through it.
- **Gating**: pages wrap gated content in `<Gate feature="…">`; actions pass `feature`; the locked state explains why and offers the way back. Entitlements come from the `vendor_entitlements` RPC (contract §Billing), cached per request.
- **Toasts**: `import { toast } from '@/components/ahia/toast'` — `toast.success / error / info / promise`. Never `sonner`, never `alert`.
- **Dialogs**: `ResponsiveDialog` for forms, `ConfirmDialog` for anything destructive (close stall, log out, delete item, cancel subscription). **Never `window.confirm`/`alert`.**
- **Money** is integer kobo; `Money` component / `formatNaira`.
- **Secrets** (`PAYSTACK_SECRET_KEY`, service role) never in the vendor app's client or server actions — bank resolution and payment verification go through the Edge Functions Obi ships; the vendor app calls them with the user's JWT via `invokeEdgeFunction` (user-token variant) in `@/lib/edge`.
- **Copy**: the vendor's vocabulary (stall, kitchen, customers, runners, market day), sentence case, active voice; buttons say what happens.

## Findings — talk to each other

`08-FINDINGS.md` is append-only, one entry per finding: a bug you hit, a gotcha in a primitive or the schema, a pattern that worked, a decision others must know. Read it before you start each page; append when you learn something another agent would otherwise rediscover. Critical ones (data loss, security, everyone blocked) also go to `main` by SendMessage immediately.

## Quality bar (in addition to the admin bar)

Phone screenshots at 360 and 390 wide, desktop at 1440, light and dark, every page and every dialog · no horizontal page scroll at any width · inputs 16px on phones · keyboard: Ctrl/⌘+B, Esc · `prefers-reduced-motion` respected · Lighthouse-style basics: `manifest`, icons, theme colour, `viewport-fit` · every audited action visible in the admin's vendor Logs tab.

## Models and quota (supervisor rule, added 2026-09-08)

The top model tier (Fable) has a separate, quickly-exhausted quota: each agent run in this build cost 500–640k tokens, and two Fable agents at once drained a five-hour window in about forty minutes. **Wave 1 was the only work that needed it.** From here every agent runs on Sonnet (Opus only where a slice proves genuinely subtle, by the supervisor's decision). Keep runs lean: read what your task file names, not the whole repo; do not re-read a file you have already read; prefer one broad `rg`/`grep` over many small ones; do not tail your own dev-server logs in a loop. If a page needs a shape you cannot infer, ask in `06-REQUESTS.md` rather than reading the whole schema.
