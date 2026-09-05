# Umunnachi Errand Platform

A bilingual (English + Igbo) errand & delivery marketplace for Umunnachi, Anambra State, Nigeria. Four roles: **Customer**, **Runner**, **Vendor**, **Admin**. Signature feature: **Diaspora Mode** — Nigerians abroad can pay in GBP/USD/EUR for errands delivered to family in Umunnachi.

Status: **pre-build**. UI/UX mockups complete. Architecture and roadmap documented. Scaffolding pending.

## Documentation

| Doc | Purpose |
|---|---|
| [docs/QUICKSTART.md](docs/QUICKSTART.md) | Install deps, start Supabase, run the apps |
| [docs/PRODUCT.md](docs/PRODUCT.md) | What the platform is — roles, features, catalog, geography, mockup traceability |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Stack, hosting, real-time, payments, security, observability |
| [docs/DATA-MODEL.md](docs/DATA-MODEL.md) | Postgres + PostGIS schema, state machines, RLS |
| [docs/ROADMAP.md](docs/ROADMAP.md) | 3–4 month MVP milestones, v1.5 plan, post-pilot roadmap, costs |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Architecture Decision Records — the "why" behind stack choices |
| [supabase/README.md](supabase/README.md) | Supabase CLI, migrations, seed, deploy |

## Repository layout

```
errand_app/
├── apps/
│   ├── customer-pwa/     Next.js 15 — port 3000
│   ├── runner-pwa/       Next.js 15 — port 3001
│   ├── vendor-pwa/       Next.js 15 — port 3002
│   ├── admin-web/        Next.js 15 — port 3003
│   └── marketing/        Next.js 15 — port 3004
├── packages/
│   ├── ui/               shared components (Button, Card, cn)
│   ├── db-types/         Supabase-generated TypeScript types
│   ├── api-client/       browser + server + admin Supabase clients
│   ├── i18n/             English + Igbo message bundles
│   └── config/           tsconfig, tailwind, eslint presets
├── supabase/
│   ├── migrations/       SQL migrations (identity, geography, RLS)
│   ├── functions/        Deno Edge Functions (planned)
│   ├── seed.sql          5 villages + 4 markets
│   └── config.toml
├── docs/                 all documentation
├── errand app/           UI/UX mockups (25 HTML files)
├── turbo.json
├── pnpm-workspace.yaml
└── package.json
```

## Source mockups

All UI/UX mockups live in [`errand app/`](./errand%20app/) — 25 HTML/Tailwind files across Customer, Runner, Vendor, Admin, Wallet, Diaspora, and Tracking flows. See [docs/PRODUCT.md](docs/PRODUCT.md#mockup-traceability) for a file-by-file map.

## Quick start

```bash
pnpm install
cp .env.example .env.local
supabase start           # requires Docker Desktop
pnpm db:types            # generate TS types
pnpm dev                 # run all 5 apps
```

Full instructions in [docs/QUICKSTART.md](docs/QUICKSTART.md).

## Next steps

1. `pnpm install` and verify `pnpm dev` boots all 5 apps
2. Wire up phone OTP auth via Termii (Supabase Auth custom SMS provider)
3. Build vendor menu CRUD as the first vertical slice
4. Add order lifecycle migrations following [docs/DATA-MODEL.md](docs/DATA-MODEL.md)
