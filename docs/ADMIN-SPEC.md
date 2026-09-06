# Admin Panel Specification

Ops team surface. Desktop-first (rarely used on mobile). Built with shadcn/ui on top of Next.js 15 (sidebar-08 block as the layout shell). Neutral theme.

## Who uses it

Three admin sub-roles (all held via `user_roles.role = 'admin'` for MVP — we'll split into sub-roles post-launch):

| Sub-role | Primary responsibility | Scope |
|---|---|---|
| **Ops** | Live order monitoring, dispute resolution, escalations | Read + intervene on orders, runners, vendors |
| **Growth** | Vendor onboarding, referral fraud checks, marketing | Read + write on vendors, referrals, promotions |
| **Finance** | Payout reconciliation, refund approvals, revenue reports | Read + write on payments, payouts, settings.pricing |
| **Super admin** | Everything above + settings + role grants | All of the above + admin_settings write + user_roles write |

## Sidebar layout (sidebar-08 block)

The shadcn **sidebar-08** block's primitives (`variant="inset"` — page content sits in a rounded card beside the rail) with a **flat grouped nav**: every page is visible under its section label, no collapsing. Current page highlighted.

| Block slot | What we put there | Component |
|---|---|---|
| Header | `Errand` / `Ops · Admin` badge, links to `/` | `SidebarHeader` |
| Main nav | 7 labelled groups, each page a direct link with its own icon | `SidebarGroup` × 7 |
| Bottom links (`mt-auto`, small) | Support (`mailto:ops@…`), Feedback (`mailto:feedback@…`) | `NavSecondary` |
| Footer | Signed-in admin: initials avatar, name, email. Dropdown → Account, Notifications, Log out (`POST /logout`) | `NavUser` |

The block's `NavMain` (collapsible) and `NavProjects` are not used and are removed from the repo.

## Top bar (`AdminHeader`)

Every page renders `AdminHeader` as the first child of `SidebarInset`: sidebar trigger + breadcrumbs on the left, an optional per-page `actions` slot, then a fixed right-hand cluster that every page gets without opting in.

| Control | Behaviour | Component |
|---|---|---|
| Theme | Sun/Moon button → Light / Dark / System. Light by default; Dark and System opt-in. `next-themes`, class strategy (`html.dark`), choice persisted in the browser's localStorage — nothing in the DB | `ThemeToggle` |
| Notifications | Bell with unread count. Reads `admin_recent_activity` filtered to ops-relevant events (placed, delivered, vendor/runner declined, cancellations, no-runner, disputed, refunded); refreshes every 60 s while the tab is visible. Unread = newer than a per-browser "seen at" watermark; closing the menu or **Mark all read** advances it. Each row links to the order | `NotificationsMenu` |
| User | Initials avatar → name, email, `Admin` badge; Account settings, Notifications sent, Log out (`POST /logout`, same route as the sidebar footer) | `UserMenu` |

The signed-in admin is resolved once in the `(admin)` layout and published through `AdminUserProvider`, so the header never re-fetches auth per page. Intermediate lifecycle events (preparing, offered, picked up, en route…) are intentionally kept out of the bell — they belong on Live orders.

```
┌───────────────────────────────────────┐
│ [✓] Errand                            │
│     Ops · Admin                       │
├───────────────────────────────────────┤
│ OVERVIEW                              │
│   ⌂ Dashboard              ◀ current  │
│   ◉ Live orders                       │
│ COMMERCE                              │
│   🏪 Vendors                          │
│   🧺 Menu items                       │
│   🏷 Categories                       │
│ FULFILLMENT                           │
│   📋 Orders                           │
│   🏍 Runners                          │
│   ✦ Dispatch monitor                  │
│ PEOPLE                                │
│   👥 Customers                        │
│   🔑 Roles & access                   │
│ MONEY                                 │
│   💳 Payments                         │
│   💰 Payouts                          │
│   ↺ Refunds                           │
│   🧾 Wallet recon                     │
│ GROWTH                                │
│   🎁 Referrals                        │
│   🔔 Notifications sent               │
│ PLATFORM                              │
│   ⚙ System settings                   │
│   ⚑ Feature flags                     │
│   🕘 Audit log                        │
│   📣 Announcements                    │
│                                       │
│   ⛑ Support                           │
│   ➤ Feedback                          │
├───────────────────────────────────────┤
│ [MO] MayaOfLagos                  ⇅   │
│      mayaoflagos@…                    │
└───────────────────────────────────────┘
```

(Promotions is v2 and not yet in the nav.) Edits to the block's files are limited to `NavUser`: real initials, Upgrade/Billing demo entries dropped, Log out posts to `/logout`. `nav-secondary.tsx` is untouched — its links are `mailto:`, where a plain `<a>` is correct.

## Pages inventory

### `/` — Dashboard

**Purpose**: at-a-glance health of the platform.

**Layout**: 4 stat widgets top row, 2 charts middle (orders by hour 3/5 wide, revenue 2/5), 2 tables bottom. Everything reads the `admin_*` views (`security_invoker`), loaded server-side in one `Promise.all`; a failed query collapses into a single amber banner rather than a blank page.

**Stat widgets** (`StatCard`) — the AdminLTE "small box" anatomy in shadcn neutral, without the coloured boxes: title, value and hint stacked on the left; the stat's icon in a muted tile vertically centred on the right; a full-width link bar along the bottom to the page the stat drills into.
- Revenue today (₦) + delta vs yesterday with trend arrow → Payments
- Active orders + delivered today → Live orders
- Runners online + on delivery → Runners
- Avg delivery time + vendors open → Orders

**Charts** (Recharts via the shadcn `chart` component):
- Orders by hour today (bar, Africa/Lagos)
- Revenue · last 7 days (area, delivered orders by delivery date)

**Tables**:
- Recent transactions (8, wallet movements across all users)
- Recent activity (8, order lifecycle events)

Realtime subscriptions for the dashboard are still to do — see "Realtime everywhere" below.

**Empty states**: skeleton components during load; "no data yet" cards when platform is quiet.

### `/orders` — Live orders

**Purpose**: monitor + intervene on any order.

**Layout**: filter bar → table → row-click opens right-side `Sheet` with detail.

**Filters**: status (multi), type (vendor/errand/diaspora), village (multi), time range, has-issue.

**Table columns**: ref, customer, vendor, runner, status badge, total, placed-at, actions.

**Row actions** (dropdown):
- View detail (opens Sheet)
- Contact customer (masked call)
- Contact runner (masked call)
- Force-cancel (AlertDialog with reason)
- Escalate to dispute
- Refund (opens amount picker)

**Live update**: subscribes to `admin-orders` Realtime channel. New rows animate in; status changes flash briefly.

### `/orders/[id]` — Order detail

**Purpose**: everything about one order in one place. Also opened via Sheet from `/orders`.

**Sections**:
- Header: ref, status badge, placed-at, type badge
- Live map (if in progress)
- Timeline (order_events log with actor + timestamp)
- Customer card + vendor card + runner card (all with quick contact + view links)
- Items table with snapshot prices
- Money breakdown: subtotal, delivery, service, wallet applied, payment intent status, refunds
- Actions: refund, cancel, dispute, add note
- Notes thread (admin-visible comments)

### `/dispatch` — Dispatch monitor

**Purpose**: watch dispatch decisions in real time. Debug why orders sat.

**Layout**: split panel — recent dispatch attempts on left, selected attempt detail on right.

**Attempt row** (each dispatch attempt is a row):
- Order ref, attempt #, radius, candidates found, winner (or reason for failure), latency, timestamp
- Click → right panel shows all candidates + why they weren't picked (declined / expired / no active session)

Powered by `dispatch_events` table (logged by `dispatch-order` fn).

### `/runners` — Runners

**Purpose**: manage the runner fleet.

**Views**:
- Table: name, phone, status (online/offline/on_delivery), rating, trips, active-order-link, actions
- Map view (Google Maps): live pins for all online runners, click for status

**Row actions**:
- View profile
- Suspend (with reason, forces offline)
- View earnings history
- View trip history
- Grant/revoke runner role

**Filters**: status, village, min-rating, has-active-order.

### `/runners/[id]` — Runner profile

**Purpose**: everything about one runner.

**Sections**:
- Header: avatar, name, phone, status, rating, trips, join date
- Trip history table
- Earnings summary (this week + all-time) + payout schedule
- Ratings received (last 20, with tags)
- Documents (license photo, vehicle photo, bank details — encrypted, decrypted for view with audit)
- Actions: suspend, adjust earnings, force offline

### `/vendors` — Vendors

**Purpose**: manage the vendor catalog.

**Layout**: table with search + filters. Row actions similar to runners.

**Columns**: shop name, owner, category, market, village, rating, order count 7d, status badge (open/closed/suspended).

**Actions**: view profile, view menu, view orders, suspend, adjust commission %, verify.

### `/vendors/[id]` — Vendor detail

**Sections**:
- Header + info
- Menu items table + inventory levels
- Orders (recent 30) with revenue chart
- Ratings + reviews
- Payout history
- Actions: suspend, feature (boost in recs), adjust commission

### `/customers` — Customers

**Purpose**: user directory + support lookup.

**Table**: name, phone, join date, orders count, LTV, last order, status.

**Row actions**: view profile, credit wallet (with reason), refund, ban, view referral chain.

### `/payments` — Payments

**Purpose**: reconciliation.

**Table**: ref, provider, amount, currency, status, related order, timestamp.

**Filters**: provider (Paystack/Flutterwave/Stripe), status, currency, date range.

**Export**: CSV button for Metabase / accountant workflows.

### `/payouts` — Payouts

**Purpose**: manage runner + vendor withdrawals.

**Tabs**: pending, processing, completed, failed.

**Actions**: approve pending, retry failed, view Paystack Transfer ref.

### `/refunds` — Refunds

Similar layout to payouts.

### `/wallet-recon` — Wallet reconciliation

**Purpose**: catch any drift between wallet balances and transaction history.

Runs a daily job that computes `SUM(transactions) = balance` per wallet. Discrepancies surface here for investigation.

### `/referrals` — Referrals

**Purpose**: monitor referral program + catch fraud.

**Table**: referrer, invitee, code, status, invitee's first order, reward payout status, timestamps.

**Fraud signals** flagged:
- Same device fingerprint across referrer + invitee
- Same IP subnet
- Invitee cancelled first order
- Rapid chain (>5 referrals in 24h)

### `/notifications` — Notifications sent

**Purpose**: audit log for all outbound notifications (SMS, WhatsApp, email, push).

**Table**: channel, user, template, sent-at, provider ref, status.

Useful for "did the customer actually get the SMS?" questions.

### `/settings` — System settings

**Purpose**: edit `admin_settings` (see [CONFIG.md](./CONFIG.md)).

**Layout**: `Tabs` with sections — Pricing, Dispatch, Timings, Cancellation, Referrals, Recs, Hours, Contact, Feature flags.

**Each row**: current value, description, [Edit] button. Edit opens `Dialog` with form + confirmation. Dual-approval keys show "Pending approval by second admin" until approved.

**Change history**: sidebar shows recent changes across all settings, click to view diff.

### `/feature-flags` — Feature flags

Subset of settings, but visualized as toggle switches for fast iteration.

### `/audit-log` — Audit log

**Purpose**: who did what, when.

Table of all `audit_log` entries. Filterable by actor, entity, action, date.

Rows link to affected entities (open the order / vendor / user).

### `/announcements` — Announcements

**Purpose**: broadcast messages to customers, vendors, or runners.

**Editor**: markdown → shows up as in-app banner on target apps.

### `/roles` — Roles & access

**Purpose**: grant + revoke admin sub-roles. Bootstrap first admin via SQL, all subsequent via this page.

**Layout**: users table with role chips. Add role via dropdown.

## Design conventions

- **Neutral base color**, dark mode preferred (ops teams work at all hours).
- **Compact density**: `text-sm`, `gap-4`, `p-4`.
- **shadcn components only** — no ad-hoc styled divs. If it doesn't exist as a shadcn primitive, we compose from existing ones.
- **Sheets for detail**, `Dialog` for confirmations, `AlertDialog` for destructive actions.
- **Table row actions** always via `DropdownMenu`.
- **Every list has**: search, filter chips, empty state, loading skeleton, error card.
- **Every mutation**: optimistic update + rollback on error + toast confirmation.
- **Every long list**: virtualized with `@tanstack/react-virtual` if > 200 rows.

## Realtime everywhere

Any page that shows current data subscribes to Supabase Realtime. Row inserts/updates flow in without polling. Visual feedback: brief background pulse on updated rows, subtle badge on new rows.

## Audit + safety

- Every admin action writes to `audit_log` with `actor_id`, `action`, `entity_type`, `entity_id`, `before`, `after` JSONB
- Destructive actions require typed confirmation ("Type SUSPEND to confirm")
- Dual-approval for high-impact settings (commission %, referral rewards, dispatch tunings)
- Session timeout: 30 min idle
- IP allowlist (post-pilot): only office + VPN

## Not in v1

- Multi-tenant / multi-town (v2)
- Automated fraud rules engine (v2 — for now, flags only)
- Bulk operations (v2)
- Vendor self-service onboarding portal (v2 — all onboarding through admin for now)
- SSO for admin (v2 — phone OTP is fine for pilot)
