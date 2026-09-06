# Chidi — Growth & platform

Port 3106 · Branch `agent/chidi` · Worktree `C:\Users\DELL\errand_app-wt\chidi`

Referrals and fraud signals, the outbound-notification audit, the admin audit log, and announcements. Load `nextjs-developer`, `react-expert`, the Vercel `shadcn` skill.

## You own

`src/app/(admin)/referrals/**` · `src/app/(admin)/notifications/**` · `src/app/(admin)/audit-log/**` · `src/app/(admin)/announcements/**` · `src/components/growth/**`.

## Contract items you own (02-CONTRACT → Growth & Platform)

Views `admin_referrals`, `admin_notifications`, `admin_audit_log` · table `announcements` · RPCs `admin_upsert_announcement`, `admin_delete_announcement`, `admin_flag_referral`, `admin_void_referral_reward`, `admin_resend_notification`. Refine in your first 30 minutes (especially the fraud-flag definitions, which Obi computes in SQL).

## Deliverables

### `/referrals` — Referrals

Summary cards: referrals 30d, converted, rewards paid (₦), flagged. `DataTable` on `admin_referrals`: referrer (`UserChip`), invitee (`UserChip`), code (mono), status badge, invitee's first order (link + when), reward status + amount, flags as small warning badges with tooltips explaining each. Facets: status, flagged, reward status, date range. Row → `Sheet`: chain view (who referred the referrer; who the invitee referred), timeline, flags with reasons. Row actions: Flag (Dialog: flag `Select` + note) · Void reward (destructive confirm with reason; refuses if already paid — explain).

### `/notifications` — Notifications sent

`DataTable` on `admin_notifications`: channel badge (push / sms / whatsapp / email / in_app), recipient (`UserChip`), template, status badge, provider ref, sent, error (truncated). Facets: channel, status, template, date range. Search recipient/phone. Row → `Sheet`: rendered payload, provider response / error (JSON viewer), related order if any. Row action: **Resend** (confirm → `admin_resend_notification`; note that delivery happens when the `send-notification` function ships; the row shows `pending`). Summary strip: sent / failed / delivered for the filter.

### `/audit-log` — Audit log

`DataTable` on `admin_audit_log`: when, actor (`UserChip`), action (mono badge), entity (type + short id, link to the entity page when it is an order / vendor / runner / customer / setting), ip. Facets: actor, entity type, action, date range. Row → `Sheet`: before / after side-by-side with a JSON diff (Amara's `json-viewer` diff mode; if it is not there yet, a two-column pretty JSON is fine and you swap later). This page is the proof that every agent's actions are audited — spot-check that other agents' RPCs show up here and report anything missing.

### `/announcements` — Announcements

Table on `announcements`: title, audience badges (customer / runner / vendor / admin), window (starts → ends), active `Switch`, author, updated. Header action **New announcement** → `ResponsiveDialog`: title, markdown body (`Textarea`) with a live preview toggle (render a safe subset: headings, bold, links, lists — no raw HTML), audience checkboxes, start/end date-time, active. Edit reuses it. Delete → destructive confirm. Preview card showing how the banner will read in an app.

## Order of work

1. Refine contract; requests to Obi. 2. `/audit-log` first — it exists in the schema today and is what the supervisor uses to check everyone's work. 3. `/notifications`. 4. `/announcements` (needs Obi's table; scaffold the dialog meanwhile). 5. `/referrals`. 6. Merge `main` for kit + types. 7. Screens, actions, report.

## Acceptance

Four routes on real data · audit-log shows entries from at least three other agents' RPCs by the end · markdown preview safe (no script/HTML injection) · void reward refuses on paid · screenshots desktop/mobile/dark · typecheck/lint green.
