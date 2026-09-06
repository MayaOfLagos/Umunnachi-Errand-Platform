# Admin build — the brief

**Mission.** Take the Errand admin (`apps/admin-web`) from four read-only lists to a fully wired operations console: every entry in the sidebar is a real page, every page reads live Supabase data through typed views, every action goes through an audited server path, and the whole thing typechecks, builds, and has been looked at in a browser before it is called done.

**Who.** Eight named agents working in parallel, each in their own git worktree and branch, coordinated by the supervisor (the main Claude session, addressed as `main`). Names and slices are in [02-TASKS](./03-TASKS/). The rules of engagement are in [01-GUIDELINES](./01-GUIDELINES.md). The data contract is in [02-CONTRACT](./02-CONTRACT.md).

**Scope, verbatim from the product owner, tightened:**

1. Build and wire every sidebar page, its inner pages, dialogs and actions: Dashboard (exists), Live orders, Vendors, Menu items, Categories, Orders, Runners, Dispatch monitor, Customers, Roles & access, Payments, Payouts, Refunds, Wallet recon, Referrals, Notifications sent, System settings, Feature flags, Audit log, Announcements.
2. Build the endpoints those pages need: Postgres views for reads, SQL functions (RPC) for state changes, Next server actions as the transport, Edge Functions only where an external provider is involved.
3. Use shadcn components only. Quick-create and edit flows use `Dialog` (or the responsive dialog that becomes a `Drawer` on mobile). Destructive actions use `AlertDialog`. Notifications use the Base UI toast at `components/ui/toast` — never sonner.
4. System settings must be wired end to end: every key in `admin_settings` editable from the UI through the RPC, with history, and dual approval where flagged. Secrets never appear in settings or the database; they live in `.env` only.
5. Seed rich, realistic demo data so every page has something to show, then verify visually with real screenshots, not assumptions.
6. Finish with typecheck, lint, and `next build` green, then commit.

**Non-goals for this run.** The customer, runner and vendor PWAs. Igbo translations. Realtime subscriptions on every page (Live orders and Dispatch get them; others poll or refresh). Production deployment.

**Definition of done, per page.** Reads real data · loading, empty and error states designed · filters/search/sort/pagination where there is a list · every action confirmed (destructive) or validated (forms), audited, and toasted · desktop and mobile screenshots attached to the agent's report · no console errors · typecheck + lint green on the agent's branch.

**Model of work.** Contract first: an agent that needs a view or an RPC writes the shape into the contract and keeps building against it; the schema owner implements it and the supervisor merges. Nobody waits idle. Nobody edits what they do not own. Every question that blocks you goes to the supervisor immediately; every decision you make alone goes in your report so it can be reviewed.
