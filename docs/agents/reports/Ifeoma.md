# Report — Ifeoma · System settings & feature flags

Branch: `agent/ifeoma` · Worktree: `C:\Users\DELL\errand_app-wt\ifeoma` · Port: 3107

## Status

**review** as of 02:10 (2026-09-07). Typecheck: green · Lint: green · Prettier: applied to every file below.
Last commit: `07aa907` `[Ifeoma] settings: review pass — blocked states, error boundaries, dead code`.
Dev server stopped (port 3107 clear). `main` merged in at `b3a001b`.

Commits on the branch: `418a218` (scaffold) → `b533f27` (supervisor WIP checkpoint, already merged into main as `b3a001b`) → `02a2065` (registry order, optimistic switch, layout fixes) → `07aa907` (code-reviewer pass).

## What was built

### `/settings` — System settings

- **All 44 keys** in `admin_settings`, read from `admin_settings_with_pending`, grouped into **nine tabs** in `docs/CONFIG.md` order: Pricing · Dispatch · Timings · Cancellation · Referrals · Recommendations · Hours · Support & brand · Feature flags (read-only, links to `/feature-flags`). Rows inside a tab follow CONFIG.md order, not the alphabet. Tab lives in the URL (`?tab=dispatch`).
- **Search** (`?q=`) across key, label and description; replaces the tabs with one flat list plus a "Clear search" affordance and its own empty state.
- **Row** (`Item`): curated label, dual-approval / public / awaiting-approval badges, description, key in mono, value rendered by type, "changed by X, N ago", **Edit**. Each row carries `id={key}` so `/feature-flags` can deep-link to it.
- **Type-aware editor** in a `ResponsiveDialog` (Dialog on desktop, Drawer on mobile), driven by the registry in `components/settings/key-meta.ts` and validated by the zod map in `settings/_lib/schemas.ts`:
  | Type | Control | Keys |
  |---|---|---|
  | kobo | ₦ input, stored as kobo, raw kobo in a tooltip | 8 keys |
  | percent | numeric + `%` addon | service fee, commission |
  | multiplier | `×` addon | night, rain |
  | integer | numeric + unit addon | attempts, seconds, minutes, counts |
  | boolean | `Switch` | `dispatch.parallel_offers` |
  | time | native time input, `HH:MM` | 4 hours keys |
  | text / phone / timezone | input · E.164-validated input · `NativeSelect` of IANA zones | support & brand |
  | number list | ordered "Attempt N" rows, add/remove, must ascend | `dispatch.radius_expansion_km` |
  | fixed-key map | labelled grid (kobo or %) | `pricing.min_order_kobo`, `cancellation.refund_pct`, `recs.weights` |
  | village multipliers | village `NativeSelect` (from the `villages` table) × multiplier, add/remove | `pricing.surge_zones` |
  | JSON fallback | validated textarea | any key the registry has not met |
  Each editor shows the current value, a live "Saves as …" preview, a plain-English **consequence** line where it matters (`dispatch.offer_ttl_seconds` above 30 shows the CONFIG.md load-test warning in a destructive Alert; commission changes name the repricing), and — for dual-approval keys — an optional note plus "You will not be able to approve it yourself". Save is disabled when nothing changed, when the value is invalid, and when the key already has an open proposal (with the reason on the button).
- **Pending approvals card** at the top when proposals exist: current → proposed, proposer, note; **Approve** (ConfirmDialog, disabled with a tooltip for the admin who proposed it) and **Reject / Withdraw** (ConfirmDialog with a required reason). Below it, the last five **recently decided** proposals with the approver and rejection note.
- **Recent changes rail** (right 1/3, sticky): last 20 rows of `admin_settings_history_view`, each collapsible to a `JsonDiff` before/after table.
- **Export JSON**: downloads the `admin_settings_public` snapshot (34 keys) as a dated fixture file for the client apps.
- **Secret guard**: `loadSettings` drops any key matching `/key|secret|token|password|smtp/i` **server-side, before the value reaches React**, and the page shows a destructive Alert naming the offending keys (names only, never values) and telling the operator to delete and rotate. The same guard is repeated in the server action and exists in `admin_update_setting`. No key in the table matches today, so the banner does not render.

### `/feature-flags` — Feature flags

- Every `features.*` key from `admin_feature_flags`: label, On/Off badge, description, key (linking back to its settings row), who changed it last, rollout % from the `feature_flags` layer, and a `Switch`.
- The Switch flips **optimistically** (`useOptimistic`) so it does not sit still for the second the RPC + revalidate takes; a failed write snaps it back.
- Risky flags (`features.diaspora_mode`, `features.pharmacy_category`, `features.custom_errands`) show a "Confirms before off" badge and open a destructive `ConfirmDialog` spelling out what customers lose before turning off.
- Empty state explains that flags come from migrations, not from the admin.

Both routes have `metadata.title`, `loading.tsx` skeletons, `error.tsx` boundaries, and per-query error states so one failing read does not blank the page.

## Endpoints introduced or requested

Everything was already implemented by Obi against the contract I filed as R-Ifeoma-1; I introduced no new schema.

| Kind   | Name                                                          | Status                                             | Notes |
| ------ | ------------------------------------------------------------- | -------------------------------------------------- | ----- |
| view   | `admin_settings_with_pending`                                 | implemented (`20260907000001_admin_views_batch1`)  | the settings list |
| view   | `admin_settings_history_view`                                 | implemented (same)                                 | Recent changes rail |
| view   | `admin_settings_pending_view`                                 | implemented (same)                                 | approvals card, open + resolved |
| view   | `admin_feature_flags`                                         | implemented (same)                                 | `/feature-flags` |
| view   | `admin_settings_public`                                       | pre-existing                                       | Export JSON |
| table  | `admin_settings_pending`                                      | implemented (same)                                 | read through the views only |
| table  | `villages`                                                    | pre-existing                                       | names for the surge editor |
| rpc    | `admin_update_setting`                                        | implemented (`20260907000002_admin_rpcs`)          | `applied` / `pending` / `unchanged` all handled |
| rpc    | `admin_approve_setting`                                       | implemented (same)                                 | `self_approval` also enforced in the UI |
| rpc    | `admin_reject_setting`                                        | implemented (same)                                 | note required |
| rpc    | `admin_set_feature_flag`                                      | implemented (same)                                 | writes the setting + mirrors `feature_flags` |
| action | `updateSetting`, `approveSetting`, `rejectSetting`, `setFeatureFlag` | local (`settings/_lib/actions.ts`)          | all through `adminAction`; RPCs write their own audit rows |

## Screenshots (looked at, not just taken)

All under `C:\Users\DELL\errand_app-wt\ifeoma\.qa\shots\`.

| Page / state | Desktop | Mobile | Dark |
| --- | --- | --- | --- |
| /settings — Pricing | `settings-pricing.png` | `settings-mobile.png` (full) | `settings-dark.png`, `settings-mobile-dark.png` |
| /settings — Dispatch | `settings-dispatch.png` | | |
| /settings — Timings | `settings-timings.png` | | |
| /settings — Cancellation | `settings-cancellation.png` | | |
| /settings — Recommendations | `settings-recommendations.png` | | |
| /settings — Hours | `settings-hours.png` | | |
| /settings — Support & brand | `settings-support.png` | | |
| /settings — Feature flags (read-only) | `settings-features.png` | | |
| /settings — search `?q=fee` | `settings-search.png` | | |
| Editor · kobo | `editor-kobo.png` | | |
| Editor · kobo map | `editor-kobo-map.png` | `editor-mobile-drawer.png` | |
| Editor · percent + dual approval | `editor-percent-dual.png` | | |
| Editor · percent map (refund policy) | `editor-percent-map.png` | | |
| Editor · multiplier | `editor-multiplier.png` | | |
| Editor · number list (radii) | `editor-number-list.png` | | |
| Editor · boolean | `editor-boolean.png` | | |
| Editor · time | `editor-time.png` | | |
| Editor · village multipliers | `editor-village-surge.png`, `editor-village-surge-added.png` | | |
| Editor · dual proposal being written | `editor-dual-proposal.png` | | |
| Editor · blocked by an open proposal | `editor-pending-blocked.png` | | |
| Approve dialog | `approve-dialog.png` | | |
| Reject dialog (reason filled) | `reject-dialog.png` | | |
| Self-approval refused (tooltip) | `self-approval-blocked.png` | | |
| Settings after approve/reject/propose | `settings-after-dual-approval.png` (full) | | |
| History diff expanded | `history-diff.png` (full) | | |
| Applied change live in the list | `applied-toast.png` | | |
| /feature-flags | `feature-flags.png` (full) | `feature-flags-mobile.png` (full) | `feature-flags-dark.png` |
| /feature-flags — risky confirm | `feature-flags-risky-confirm.png` | | `feature-flags-mobile-dark-confirm.png` |
| /feature-flags — flag switched on | `feature-flag-toggled.png` | | |

No console errors or page errors were reported by the harness on any of these, except one `<dl> inside <p>` hydration warning that I found and fixed.

## Actions exercised against seeded data

Verified in the UI and then in `audit_log` over PostgREST as the QA admin — all five audit action names present:

| What | Result | Audit row |
| --- | --- | --- |
| Approve the demo admin's `dispatch.offer_ttl_seconds` 15 → 20 | applied; value live, proposal moved to "Recently decided · Approved" | `setting_change_approved` with `proposed_by` |
| Reject the demo admin's `pricing.vendor_commission_pct` 10 → 12.5 with a note | rejected; value stayed 10%, note shown on the resolved row | `setting_change_rejected` with the note |
| Propose `referral.reward_referrer_kobo` ₦500 → ₦600 as the QA admin | pending; row badged, Approve disabled with "You proposed this change, so another admin has to approve it" | `setting_change_proposed` with the note |
| Edit `pricing.rain_multiplier` 1.15 → 1.2, then back to 1.15 | applied both times; history rail and the row updated immediately | two `setting_updated` |
| Switch `features.parcels_category` off → on → off | applied both times; setting and `feature_flags` mirror both written | `feature_flag_set` + `setting_updated` per change (4 rows) |

Data left behind: one open proposal (`referral.reward_referrer_kobo` → ₦600, proposed by the QA admin) so the approvals card is not empty for other agents' screenshots. Every other value is back at its seeded setting; the two seeded proposals are resolved (one approved, one rejected) and `dispatch.offer_ttl_seconds` is now **20**, not 15, because that approval was the demo.

## Decisions I made alone (review these)

1. **Which seeded proposal to approve and which to reject.** I approved `dispatch.offer_ttl_seconds` → 20 (internal, small blast radius) and rejected `pricing.vendor_commission_pct` → 12.5, so commission stays at the seeded 10% and Adaeze's `effective_commission_pct` screenshots do not shift under her.
2. **A ninth "Feature flags" tab on `/settings`**, read-only with a link, rather than hiding `features.*`. It keeps "every key in the table is visible here" true while `/feature-flags` stays the only write path — which is what the contract's source-of-truth decision requires.
3. **Secret-shaped key *names* are shown in the warning banner; values never are.** An operator cannot delete the offending row without knowing which one it is. No matching key exists today.
4. **No react-hook-form in the editor.** The house pattern names RHF + zod, but this form is one field whose *type* is chosen at run time (and is sometimes a list or an object), which a static resolver models badly. Validation is still zod, in `_lib/schemas.ts`; the markup still uses the `Field` primitives. Flagging it because it is a deliberate deviation.
5. **`sameValue` compares jsonb semantically** (keys sorted) rather than by `JSON.stringify`. Postgres stores jsonb keys shortest-first, so a stringify comparison reported unchanged objects as changed and offered a pointless Save.
6. **Rollout % is shown but labelled as unused** ("Rollout % is the feature_flags layer — no app reads it yet"). `admin_set_feature_flag` deliberately does not touch `rollout_percentage`, so an enabled flag can sit at 0% — which looks wrong until you know the two layers are separate.
7. **`support.hours`, `brand.*` and other display copy are editable with only length validation.** They are shown to customers verbatim; there is no profanity or format check.

## Known gaps / follow-ups

- **The JSON fallback editor is unexercised.** Every key in the table is in the registry, so there is no screenshot of it. It is reachable the moment a migration adds a key the registry has not met — which is exactly what it is for.
- **`pricing.surge_zones` was never saved with a village.** The editor was screenshotted with one picked and the "Saves as" preview correct, but I did not commit a surge to the live config; leaving a village surging would distort other agents' pricing screenshots.
- **No realtime.** CONFIG.md mentions an `admin-settings-changed` broadcast so open admin sessions see changes immediately. Not built — the page revalidates on its own writes only. Cheap to add later; out of scope per the brief's non-goals.
- **The history rail is not filterable or paginated** — it is the last 20 rows, full stop. A per-key history view would want its own page.
- **Seven separate `createServerClient()` calls** on `/settings` (one per query, in a `Promise.all`). Harmless against a hosted project, but a shared client passed into the query functions would be tidier if the kit ever grows one.
- **Timezone list is hard-coded** to eight IANA zones plus whatever is currently stored. A full zone list would need `Intl.supportedValuesOf('timeZone')` and a combobox.

## Notes for the supervisor

- **`dispatch.offer_ttl_seconds` is now 20** (was 15) because approving it was the dual-approval demo. If anyone wants the seeded value back, propose 15 and have a second admin approve — or re-run Obi's seed.
- One open proposal is deliberately left in the queue (see above). If you want `/settings` to screenshot with an empty approvals card, reject it.
- Nothing outside my slice was touched: `src/app/(admin)/settings/**`, `src/app/(admin)/feature-flags/**`, `src/components/settings/**` only. No kit, shell, migration, type or package file was edited, and no request to Amara or Obi was needed — the contract items Obi shipped matched what the page needed exactly.
- `next build` was not run (typecheck + lint only, per the quality bar); worth including in the final whole-app build.
