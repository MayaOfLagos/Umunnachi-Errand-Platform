# Quickstart

Get the monorepo running locally in ~15 minutes.

## Prerequisites

| Tool | Version | Install |
|---|---|---|
| Node.js | ≥ 20 | https://nodejs.org (or `nvm install 20`) |
| pnpm | ≥ 10 | `npm install -g pnpm` |
| Docker Desktop | latest | https://www.docker.com/products/docker-desktop (required for local Supabase) |
| Supabase CLI | latest | `winget install Supabase.CLI` (Windows) / `brew install supabase/tap/supabase` (macOS) / see [Supabase docs](https://supabase.com/docs/guides/cli/getting-started) |
| Git | 2.40+ | https://git-scm.com |

## Install

```bash
pnpm install
```

This installs deps for the workspace root, all `apps/*`, and all `packages/*`.

## Environment

```bash
cp .env.example .env.local
```

Fill in real values after starting Supabase (below). For anything else — Paystack, Stripe, Termii — test keys are fine for local dev; leave blank if not exercising that flow.

## Start Supabase (local)

Docker Desktop must be running.

```bash
supabase start
```

First run pulls container images (~5 min). It prints URLs and keys — copy the `API URL`, `anon key`, and `service_role key` into `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<from supabase start output>
SUPABASE_SERVICE_ROLE_KEY=<from supabase start output>
```

Migrations + seed data run automatically. Verify at http://localhost:54323 (Supabase Studio) — you should see 5 villages and 4 markets.

## Regenerate TypeScript types

```bash
pnpm db:types
```

Writes `packages/db-types/src/database.ts`. Re-run after any schema change.

## Run the apps

All apps at once (via Turborepo):

```bash
pnpm dev
```

Or a single app:

```bash
pnpm --filter @errand/customer-pwa dev
pnpm --filter @errand/runner-pwa   dev
pnpm --filter @errand/vendor-pwa   dev
pnpm --filter @errand/admin-web    dev
pnpm --filter @errand/marketing    dev
```

## Ports

| App | URL |
|---|---|
| Customer PWA | http://localhost:3000 |
| Runner PWA | http://localhost:3001 |
| Vendor PWA | http://localhost:3002 |
| Admin Web | http://localhost:3003 |
| Marketing | http://localhost:3004 |
| Supabase API | http://localhost:54321 |
| Supabase Studio | http://localhost:54323 |
| Supabase Inbucket (email/SMS log) | http://localhost:54324 |

## Common commands

```bash
pnpm build            # build all apps + packages
pnpm typecheck        # typecheck everything
pnpm lint             # lint everything
pnpm format           # prettier write
pnpm format:check     # prettier check (CI)

pnpm db:reset         # rebuild local Supabase from migrations + seed
pnpm db:diff          # generate a migration from live DB changes
pnpm db:push          # apply local migrations to linked remote project
pnpm db:types         # regenerate TypeScript types
```

## Cloud (production) setup

1. Create a Supabase project: https://supabase.com/dashboard
2. Region: **eu-west-1** (Ireland) — closest to Nigeria
3. Enable extensions in dashboard: `postgis`, `pgcrypto`, `uuid-ossp`, `pgsodium`
4. Link locally:
   ```bash
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```
5. Create Vercel projects for each app in `apps/`, set root dir accordingly
6. Wire secrets: Supabase URL/keys, Paystack, Stripe, Termii, Resend into Vercel + Supabase

## Troubleshooting

**"supabase: command not found"** — install the CLI per prerequisites table.

**Docker "Cannot connect" errors** — start Docker Desktop and wait until the whale icon is steady.

**`pnpm install` fails on native modules** — ensure Node 20+ (`node --version`); delete `node_modules` and lockfile, retry.

**Ports already in use** — kill previous `pnpm dev` processes, or edit ports in each app's `package.json` `dev` script.

**Types out of date** — run `pnpm db:types` after any migration.
