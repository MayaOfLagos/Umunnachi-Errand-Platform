# Ifeoma — System settings & feature flags

Port 3107 · Branch `agent/ifeoma` · Worktree `C:\Users\DELL\errand_app-wt\ifeoma`

The product owner's explicit requirement: every setting wired to its endpoint and working, ready for integration, with nothing secret anywhere near it. Load `nextjs-developer`, `react-expert`, the Vercel `shadcn` skill. Read `docs/CONFIG.md` twice.

## You own

`src/app/(admin)/settings/**` · `src/app/(admin)/feature-flags/**` · `src/components/settings/**`.

## Contract items you own (02-CONTRACT → Settings)

Table `admin_settings_pending` · views `admin_settings_with_pending`, `admin_settings_history_view` · RPCs `admin_update_setting`, `admin_approve_setting`, `admin_reject_setting`, `admin_set_feature_flag`. In your first 30 minutes: read `supabase/migrations/20260905000010_admin_settings.sql` and the `feature_flags` table, decide with Obi (via a request) whether `features.*` in `admin_settings` or the `feature_flags` table is the single source of truth for clients, and write the answer into the contract.

## Deliverables

### `/settings` — System settings

Layout: `Tabs` per group in `docs/CONFIG.md` order — Pricing · Dispatch · Timings · Cancellation · Referrals · Recommendations · Hours · Support & brand — plus a right-hand **Recent changes** sidebar (last 20 from `admin_settings_history_view`, each expandable to a from → to diff) and a **Pending approvals** card at the top when any exist.

Each setting row (`Item`): humanised label (from the key, with a curated override map for the awkward ones), description from the table, current value rendered by type (kobo → ₦ with the raw kobo in a tooltip, percentages with %, times as HH:MM, booleans as a `Switch`, arrays as chips, objects as compact JSON), dual-approval and public marks as small badges, updated-by/when, **Edit**.

Edit → `ResponsiveDialog` with a **type-aware editor** driven by a schema map in `_lib/schemas.ts` (zod per key: integers with min/max, percentages 0–100, `HH:MM` times, arrays of numbers, per-village multiplier objects with village names from the `villages` table, JSON fallback with validation). Show the current value, the new value, and a plain-English consequence line where it matters (`dispatch.offer_ttl_seconds` above 30 shows the CONFIG.md warning; commission changes show the dual-approval notice). Submit → `admin_update_setting`; result `applied` toasts and refreshes, `pending` toasts "Sent for second-admin approval" and the row shows the pending badge with the proposed value.

Pending approvals: list with key, current → proposed, proposed by/when; **Approve** and **Reject** (reject asks for a note). The UI disables Approve for the admin who proposed it, with the reason; the RPC enforces it too.

Header actions: search keys, **Export JSON** (the public snapshot, from `admin_settings_public`, as a downloadable file for the client apps' fixtures).

### `/feature-flags` — Feature flags

List (`Item` rows) of every flag: label, key (mono), description, `Switch`. Risky flags (`features.diaspora_mode`, anything that hides a live category) confirm before switching. Each change → `admin_set_feature_flag`, audited, with a "who changed it last" line. Link back to the settings tab for the underlying key when flags are mirrored. Empty state if the table is empty explains where flags come from.

## Order of work

1. Read the settings migration and CONFIG.md; decide the source of truth with Obi; refine the contract. 2. Scaffold `/settings` tabs on `admin_settings` directly today (read-only) so the layout is real. 3. Build the schema map and the editor dialog; wire `admin_update_setting` when it lands (local type until then). 4. Pending approvals + history sidebar. 5. `/feature-flags`. 6. Merge `main` for kit + types. 7. Screens (every editor type), actions (an applied change, a pending one, an approve by a second admin — the QA admin account in `.qa/credentials.json` is your second admin), report.

## Acceptance

Every key in `admin_settings` editable through the UI with validation · dual approval demonstrated end to end with two admins · history shows diffs · no secret-shaped key is ever rendered or editable (assert in code: refuse keys matching `/key|secret|token|password|smtp/i` even if one appears in the table, and report it) · screenshots desktop/mobile/dark of every tab, the editor per type, pending approvals · typecheck/lint green.
