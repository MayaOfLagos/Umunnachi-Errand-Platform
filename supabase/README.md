# Supabase

Local dev + migrations + Edge Functions for the Umunnachi Errand Platform.

## Install the CLI

Windows (winget):
```powershell
winget install Supabase.CLI
```

Or via scoop / npm / standalone binary — see https://supabase.com/docs/guides/cli/getting-started.

## Start local Supabase

Requires Docker Desktop running.

```bash
supabase start          # first time — pulls images, ~5 minutes
supabase status         # print URLs + keys
```

Copy the printed `API URL` + `anon key` + `service_role key` into `.env.local` at the repo root.

## Migrations

- Located in `supabase/migrations/`, timestamped: `YYYYMMDDHHMMSS_name.sql`
- Applied in order on `supabase start` and `supabase db reset`
- To add a new migration:
  ```bash
  supabase migration new my_change_name
  # edit the created SQL file
  supabase db reset       # rebuild local DB with all migrations + seed
  ```

## Types

Regenerate TypeScript types after every migration:

```bash
pnpm db:types
```

This writes `packages/db-types/src/database.ts` — commit the diff.

## Seed data

`supabase/seed.sql` seeds the 5 villages and 4 markets. Runs automatically on local `supabase db reset` / `supabase start`. **It does not run on a plain `db push`** — for the hosted project use `--include-seed` (below). It's idempotent (`on conflict do nothing`).

For realistic demo data on top of that (users, vendors, ~45 orders, transactions), see `pnpm db:seed:demo` in the root `package.json` — it needs villages/markets to exist first.

## Deploy to Supabase Cloud

```bash
supabase link --project-ref <your-project-ref>
supabase db push --include-seed   # migrations + seed.sql (villages, markets)
supabase functions deploy         # deploy all edge functions
```

## Schema

See [`docs/DATA-MODEL.md`](../docs/DATA-MODEL.md) for the full data model. Current migrations cover Month 1 scope (identity, roles, geography, RLS baseline). Vendors, runners, orders, and payments tables are added in subsequent migrations aligned to roadmap milestones.
