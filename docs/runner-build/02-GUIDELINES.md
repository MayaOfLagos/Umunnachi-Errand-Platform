# Runner build — house rules

Read once, fully, before you write anything. These are the rules that stop six people editing one repo from producing six different apps.

---

## 1. Where you live

You have your **own git worktree at an absolute path**. Stay in it. Never `cd` into `C:\Users\DELL\errand_app` — that is the supervisor's checkout and writing there will collide with a merge in progress.

| Agent | Worktree | Branch | Dev port |
|---|---|---|---|
| Obiora | `C:\Users\DELL\errand_app-wt\obiora` | `runner/obiora` | 3401 |
| Chinelo | `C:\Users\DELL\errand_app-wt\chinelo` | `runner/chinelo` | 3402 |
| Ekene | `C:\Users\DELL\errand_app-wt\ekene` | `runner/ekene` | 3403 |
| Ifeanyi | `C:\Users\DELL\errand_app-wt\ifeanyi` | `runner/ifeanyi` | 3404 |
| Ngozika | `C:\Users\DELL\errand_app-wt\ngozika` | `runner/ngozika` | 3405 |
| Uche | `C:\Users\DELL\errand_app-wt\uche` | `runner/uche` | 3406 |

Use **your** port. Two dev servers on one port is a confusing afternoon.

---

## 2. Ownership — who may edit what

Editing a file you do not own causes merge conflicts that cost the supervisor more time than your change saved. If you need something in someone else's file, **file a request in `07-REQUESTS.md`** and keep working around it.

| Area | Owner |
|---|---|
| `supabase/migrations/**`, `scripts/seed-demo.mjs`, `supabase/functions/**` | **Obiora only** |
| `apps/runner-pwa/src/components/oso/**`, `components/ui/**`, `app/globals.css`, `app/layout.tsx`, `(runner)/layout.tsx`, `public/sw.js`, `public/manifest.json`, `tailwind`/`postcss` config, `package.json` | **Chinelo only** |
| `apps/runner-pwa/src/app/(runner)/page.tsx` (Today), `offer/**`, `delivery/**` | Ekene |
| `apps/runner-pwa/src/app/(runner)/trips/**`, `wallet/**`, `payouts/**` | Ifeanyi |
| `apps/runner-pwa/src/app/(runner)/account/**`, `profile/**`, `security/**`, `preferences/**`, `onboarding/**` | Ngozika |
| `apps/admin-web/**` | Uche |
| `docs/runner-build/**` (except your own report + the shared logs) | Supervisor |

Shared, append-only, anyone may write: `06-LOG.md`, `07-REQUESTS.md`, `08-FINDINGS.md`, and your own `reports/<You>.md`.

**Frozen for everyone except the supervisor:** `apps/runner-pwa/src/middleware.ts`, anything under `packages/`, and the root `package.json` / lockfile.

---

## 3. How you talk to each other

You are not working alone and you must not go quiet.

- **`06-LOG.md`** — append-only, newest at the bottom. One line per meaningful event. Prefix `@main` for the supervisor, `@all` for everyone, `@<name>` to reach a person. Format: `[HH:MM] [You] @who — what happened.`
- **`07-REQUESTS.md`** — you need something in a file you do not own. Use the block template at the top of that file. State clearly whether it **blocks** you. If it does not block you, say what you are shipping against in the meantime and carry on.
- **`08-FINDINGS.md`** — something you learned that will bite the next person: a gotcha, a real bug you found, a pattern worth copying. This is the highest-value document in the build. Write to it generously.
- **`reports/<You>.md`** — your final write-up when your slice is done.

Log when you start, when you hit something that changes another person's work, when you finish a route, and when you are done. Silence for an hour is a problem.

**Read the log before you start each work session.** Somebody may have answered your request or changed something under you.

---

## 4. The three-tier API rule

Every piece of data access picks the **lowest tier that works**:

1. **Direct table or view read**, protected by RLS — for plain reads.
2. **A SQL RPC** (`security definer`, self-auditing) — for anything that mutates, or any read whose rules RLS cannot express.
3. **An Edge Function** — *only* when an external provider or a secret is involved (Paystack, SMS).

If you are about to write an Edge Function, stop and check whether tier 2 does it. It usually does, it is atomic by construction, and it has no cold start on the dispatch hot path.

**Every mutation is audited.** Obiora's RPCs write the audit rows; your job is to call them and to check the row actually appeared before you call something done.

---

## 5. Secrets

Every credential lives in `.env.local` at the repo root, or in Supabase function secrets. **Never** in the database, never in `admin_settings`, never in a committed file, never in a screenshot you paste into a report. If you need a new secret, ask the supervisor in `06-LOG.md` — do not add one yourself.

---

## 6. Quality gate — run these before you say you are done

From your worktree root:

```
pnpm -w typecheck          # must be 9/9
pnpm --filter @errand/runner-pwa lint
pnpm exec prettier --check "apps/runner-pwa/src/**/*.{ts,tsx}"
pnpm --filter @errand/runner-pwa build
```

**Use `pnpm exec prettier`, never `npx prettier`.** `npx` can resolve a different Prettier version and reformat hundreds of files you never touched — this already cost the supervisor an afternoon on the last build. If Prettier flags files you did not edit, do not "fix" them; say so in the log.

---

## 7. Verify in a browser, not in your head

A passing typecheck is not a rendered page. Before you report a route done:

1. Start your dev server on **your** port.
2. Screenshot the route at **360**, **390** and **1440**, in **light and dark**.
3. Check: no horizontal scroll, no console errors, no 5xx, skeleton matches the real layout, every card full width below `sm`.
4. **Stop the dev server** — `taskkill /PID <pid> /T /F`. Two servers left running exhausted this machine's memory twice on the last build and killed everybody's work.

Playwright is at the repo root. Reuse `scripts/qa/` rather than inventing a harness.

---

## 8. Models and quota

The supervisor assigned your model to your slice. **Do not spawn sub-agents.** On the previous build, agents on the heaviest model burned through a five-hour quota window in about forty minutes and stalled the whole team. Work directly, keep your tool calls purposeful, and do not re-read files you have already read.

If you are told the quota reset and to resume, read `09-RESUME.md` first — it holds the state of play.

---

## 9. Committing

Commit early and often on your own branch, prefixed with your name:

```
git add -A && git commit -m "[Ekene] feat: offer takeover with live countdown"
```

Small commits survive a session limit. A single giant commit at the end does not.

**Never merge into `main`.** The supervisor merges, with `--no-ff`, after review. When you are told main has moved, run `git merge main` in your worktree and resolve in your own files.

---

## 10. When you are done

1. Every route renders real seeded data, verified in a browser at three widths and both themes.
2. The quality gate above is green.
3. Your report is at `docs/runner-build/reports/<You>.md` — what you built, what you found, what you deliberately did not do, and anything the supervisor must check.
4. Your board row in `05-BOARD.md` says `review`.
5. Log: `[HH:MM] [You] @main DONE: <one-line summary>; branch runner/<you> @ <sha>.`
6. Dev server stopped.

Then stop and wait. The supervisor reviews everything before it reaches `main`.
