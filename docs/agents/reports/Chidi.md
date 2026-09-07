# Report — Chidi · Growth & platform

Branch: `agent/chidi` · Worktree: `C:\Users\DELL\errand_app-wt\chidi` · Port: 3106

## Status

review as of 2026-09-07 03:15. Typecheck: green · Lint: green · Last commit: 32edc8b (merge main e0324a3 into agent/chidi)

## What was built

- `/audit-log` — `DataTable` on `admin_audit_log` (search action/entity/actor; actor, action, entity-type facets from `admin_audit_actors`/`admin_audit_actions`; date range). Row → `renderRowDetail` Sheet: actor `UserChip`, IP/user-agent, a link to the entity page when the type is known, and a `JsonDiff` before/after. Entity-type labels humanized (`wallet_recon_run` → "Wallet recon run"). Read-only page — no mutations, it is the proof surface for everyone else's actions.
- `/notifications` — `DataTable` on `admin_notifications` (search recipient/phone; channel, status, template, date facets — `admin_notification_templates` collapsed client-side into a distinct template list since it's grouped by `(template_key, channel)`). Sent/Delivered/Failed/Pending/Bounced summary strip that respects every filter except the status facet itself. Row Sheet: recipient, destination, provider + provider error, `JsonTree` payload, related-order link. Row action + Sheet button **Resend** → `admin_resend_notification`, with copy that states plainly the new row stays `pending` until the `send-notification` function ships.
- `/announcements` — `DataTable` on `admin_announcements` (search title; audience, computed-`state` facets — `state` is SQL-computed text, not a Postgres enum, so it has its own small tone map in `_lib/state.ts`). Header **New announcement** and each row's **Edit** open the same `ResponsiveDialog`: title, markdown body with a Write/Preview toggle (Preview renders the actual in-app banner look — audience badges + bold title + `MarkdownPreview` — doubling as the safe-subset check), audience checkboxes, start/end `datetime-local` inputs, active `Switch`. Inline active-toggle in the table (optimistic, rolls back on failure). Delete → destructive `ConfirmDialog`. All three RPCs (`admin_upsert_announcement`, `admin_set_announcement_active`, `admin_delete_announcement`) wired.
- `/referrals` — `DataTable` on `admin_referrals` (search referrer/invitee/code; status, flagged, reward-status, date facets). Summary cards: Referrals (30d), Converted (all-time), Rewards paid (all-time), Flagged (current count — see decisions below for why the last three aren't all 30d-scoped). Flags render as tooltipped warning badges with plain-English explanations for all nine `admin_flag_referral` literals. Row Sheet: referrer/invitee, reward, admin note, flags with reasons, a **chain view** (who referred the referrer / who the invitee referred — verified against the seed's circular pair, renders correctly both directions) and a **timeline** built from the row's own timestamps (no dedicated timeline view exists). Row actions: **Flag** (`ResponsiveDialog`, reason `Select` + note) → `admin_flag_referral`; **Clear flags** → `admin_clear_referral_flags`; **Void reward** (destructive, disabled in both the row menu and the Sheet once `rewarded_at` is set, so the refusal is enforced in the UI as well as by the RPC) → `admin_void_referral_reward`.
- `src/components/growth/entity-link.ts` — maps an `audit_log`/referral/notification `entity_type` to a route, shared by the audit-log table/sheet.
- `src/components/growth/stat-strip.tsx` — `StatTile`/`StatStrip`, the small summary-card row used by `/notifications` and `/referrals`.
- Local `user-chip.tsx`, `json-diff.tsx`, `date-range-filter.tsx`, `markdown-preview.tsx`, `relative-time.tsx` were built early (before Amara's kit batch 2) and were deleted once Amara lifted equivalents into `components/admin/*` — every page now imports the kit versions.

## Endpoints introduced or requested

| Kind | Name | Status | Notes |
| --- | --- | --- | --- |
| view | `admin_referrals`, `admin_notifications`, `admin_notification_templates`, `admin_audit_log`, `admin_audit_actors`, `admin_audit_actions`, `admin_announcements` | implemented by Obi (`20260907000001_admin_views_batch1.sql`) | exact shapes in 02-CONTRACT → Growth & Platform |
| table | `announcements` | implemented by Obi | same migration |
| column | `referrals.admin_note`, `referrals.flagged_by`/`flagged_at`, `wallet_transactions.related_referral_id` | implemented by Obi | same migration |
| rpc | `admin_upsert_announcement`, `admin_set_announcement_active`, `admin_delete_announcement`, `admin_flag_referral`, `admin_clear_referral_flags`, `admin_void_referral_reward`, `admin_resend_notification` | implemented by Obi (`20260907000002_admin_rpcs.sql`) | all seven used |
| kit | `UserChip`, `JsonViewer`/`JsonDiff`, `DateRangePicker`, `MarkdownPreview`, `RelativeTime`, `DataTable` `rowActions`/`renderRowDetail` | implemented by Amara (kit batch 2) | lifted from my local growth/* helpers, API-compatible |

No open requests — every view, RPC and kit piece I needed shipped during the run.

## Screenshots (looked at, not just taken)

All paths relative to `C:\Users\DELL\errand_app-wt\chidi\.qa\shots\`.

| Page / state | Desktop | Mobile | Dark |
| --- | --- | --- | --- |
| Audit log | `audit-log.png` | `audit-log-mobile.png` | `audit-log-dark.png` |
| Audit log — row sheet | `audit-log-sheet.png` | — | — |
| Audit log — filtered by action/entity (verification) | `audit-log-notification-resend.png`, `audit-log-announcements.png`, `audit-log-referrals.png` | — | — |
| Notifications | `notifications.png` | `notifications-mobile.png` | `notifications-dark.png` |
| Notifications — row sheet | `notifications-sheet.png` | — | — |
| Notifications — resend confirm / done | `notifications-resend-confirm.png`, `notifications-resend-done.png` | — | — |
| Announcements | `announcements.png` | `announcements-mobile.png` | `announcements-dark.png` |
| Announcements — new dialog / preview toggle | `announcements-new-dialog.png`, `announcements-preview.png`, `announcements-dialog-preview.png` | `announcements-mobile-dialog.png` (Drawer) | — |
| Announcements — edit / cleanup verification | `announcements-edited-confirmed.png`, `announcements-cleaned-up.png` | — | — |
| Referrals | `referrals.png` | `referrals-mobile.png` | `referrals-dark.png` |
| Referrals — row sheet | `referrals-sheet.png`, `referrals-sheet-chain.png` | — | — |
| Referrals — circular-pair chain | `referrals-sheet-circular.png` | — | — |
| Referrals — flag / clear / void flows | `referrals-flag-dialog.png`, `referrals-flagged-toast.png`, `referrals-clear-flags-dialog.png`, `referrals-cleared-toast.png`, `referrals-void-confirm.png`, `referrals-voided-toast.png` | — | — |

`debug-after-create.png`, `announcements-current-state.png`, `referrals-credited.png` were mid-work debugging screenshots (kept, harmless).

## Actions exercised against seeded data

- **Resend notification** (`admin_resend_notification`) — ran twice from a `Failed` `otp_login` SMS row: each created a new `pending` row (total count rose 144 → 146, Pending 18 → 20), toast "Notification queued" both times, two `notification_resent` audit rows confirmed via `/audit-log?action=notification_resent`.
- **Create/Edit/Delete announcement** (`admin_upsert_announcement` ×2, `admin_delete_announcement` ×2) — created two test announcements (one exercising the Write/Preview toggle and multi-role audience, incl. a link and a list), edited one's title, then deleted both. Table returned to the original 3 seeded rows; `audit_log` shows `announcement_created` ×2, `announcement_updated` ×1, `announcement_deleted` ×2, all as QA Admin.
- **Activate/deactivate announcement** (`admin_set_announcement_active`) — inline `Switch` toggle exercised during the above; optimistic UI confirmed, toast shown.
- **Flag / Clear flags referral** (`admin_flag_referral`, `admin_clear_referral_flags`) — flagged the Obinna→Dubem referral (`rapid_chain`, with a note), confirmed the "Referral flagged" toast and the `Rapid chain` badge appearing, then cleared it back (`referral_flags_cleared`); row returned to its original unflagged state. Both actions confirmed in `/audit-log?entity_type=referral`.
- **Void reward** (`admin_void_referral_reward`) — confirmed the UI proactively disables "Void reward" (both the row-menu item and the Sheet's footer button, with a tooltip) once `rewarded_at` is set, so a paid reward's void path can't even be reached from the UI; voided an unpaid (`Due`) reward instead — status moved to `Ineligible`/`Voided`, toast "Reward voided", `referral_reward_voided` audit row confirmed. This one test row (`NNEKA48`) is left voided rather than restored — there is no "un-void" RPC, and Ifeoma's settings report notes the same kind of intentional leftover from her own demo.

## Decisions I made alone (review these)

- **Referral summary cards aren't all scoped to 30 days.** The seed's ~12 `credited`/`paid` referrals are all 33+ days old, so scoping "Converted" and "Rewards paid" to the last 30 days showed `0` and `₦0` — technically correct but useless as a demo and, re-reading the task file, only the first card ("referrals 30d") is explicitly time-boxed in the spec text. I made Converted and Rewards paid all-time totals and kept Flagged as an unscoped work-queue count; only "Referrals (30d)" stays windowed. Each card's hint line says its scope explicitly.
- **Referral chain and timeline are built without a dedicated view.** No `admin_referral_timeline`/chain RPC exists in the contract. The chain view queries `admin_referrals` a second time (via a read-only server-action passthrough, `getReferralChain`, gated by the same RLS as the page) for "who referred the referrer" (`invitee_id = this.referrer_id`) and "who the invitee referred" (`referrer_id = this.invitee_id`); the timeline is assembled client-side from the row's own `created_at`/`invitee_first_order_at`/`flagged_at`/`rewarded_at`. Verified correct against the seed's circular pair.
- **`entity_type` → route map is best-effort for `user`.** `admin_set_user_banned` audits `entity_type = 'user'`, but the banned account could be a runner or vendor, not just a customer. I link it to `/customers/[id]` anyway since that is the closest existing page; genuinely ambiguous but harmless (worst case, a 404 on a route another agent hasn't built a detail page for yet).
- **`RelativeTime` hydration fix, found and worked around before the kit had one.** Rendering `formatRelativeTime()` directly in a Server-Component-fed table cell mismatches between SSR and the client's first paint (wall time moves in between), which React flags as a hydration error. I built a local `RelativeTime` that shows a fixed date on first render and swaps to relative time post-mount; Amara's kit version (now what every page uses) fixes it differently (`suppressHydrationWarning` + a ticking interval) — same problem, different fix, both work.
- **Void reward is prevented at the UI layer, not just the RPC.** The task file says the RPC "refuses if already paid — explain"; I additionally disable the action everywhere it's reachable once `rewarded_at` is set (row menu item `disabled`, Sheet footer button `disabled` + explanatory `title`), so the only way to hit the RPC's refusal message is a race (reward gets paid between page load and click) — in which case `ConfirmDialog` still surfaces the RPC's plain-English message inline, unchanged.

## Known gaps / follow-ups

- `same_device` and `same_ip` referral fraud flags have no automatic signal (no `signup_ip`/`device_id` columns) — this was already noted as out-of-scope in the contract; the flag literals and UI copy exist (manual flags only) for when those columns land.
- Referral chain/timeline would be better served by a dedicated view if this page grows (e.g., a proper multi-hop chain beyond one level, or timeline entries for admin notes). Flagged as a v2 idea, not filed as a request since the current version is fully functional and correct.
- The `NNEKA48` referral row (seed) is left in a `Voided` state from my exercise — cosmetic only, doesn't affect any other page or aggregate the fraud-chain acceptance criteria depend on.
- I did not verify every other agent's RPC produces a matching audit-log row beyond order/vendor/runner/user/wallet/referral/setting/payout, which were all visible in the seed data by the time I built `/audit-log`; a final spot-check right before hand-off would be worthwhile once Emeka/Adaeze/Ngozi/Okoro finish and exercise their own actions.

## Notes for the supervisor

- All four routes are on real data, all mutations exercised, screenshots reviewed. `code-reviewer` skill pass run on the full diff (injection sanitization on every `.or()`/`.ilike()` search string, the void-reward disabled-state logic, dialog/effect dependency arrays, date/timezone round-tripping in the announcement form, null-safety on nullable view columns) — no correctness or security issues found. One accepted minor: `notifications/_lib/queries.ts` duplicates its filter-building block between `loadNotifications` and `loadNotificationSummary`'s `countFor` closure rather than sharing a helper — left as-is because a generic helper over the PostgREST fluent builder's type kept losing type information across the two different `.select()` shapes (`count: 'exact'` vs `count: 'exact', head: true`), and the duplication is small, same-file, and inert (no logic drift risk from other agents touching it, since I'm the only owner of this folder).
- Merge order: no dependencies outstanding — Obi, Amara and Ifeoma are all already on `main` and merged into my branch; safe to merge `agent/chidi` whenever.
- Dev server stopped; no orphaned processes.
