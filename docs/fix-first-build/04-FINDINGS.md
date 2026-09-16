# Fix-first build — findings

Anything you discover that is not your item: a bug, a risk, something the plan
got wrong, something another agent is about to get wrong. Format:

```
### [agent] one-line title — YYYY-MM-DD
What you saw, where (`path:line`), and what you would do.
```

---

### [Money] F5 closes four-sides live defect 7: a dispute can no longer mint an unsettled delivered order — 2026-09-16

`admin_resolve_dispute(_outcome => 'delivered')` used to set `status = 'delivered'` and settle nothing
(`supabase/migrations/20260907000002_admin_rpcs.sql:249-251`). On an order that never went through
`runner_confirm_delivery` that produced a delivered order with no vendor earning, no runner fee and no
ledger rows, which `order_settlement_check` would refuse forever. Measured on 2026-09-16: **10 of the 25
disputed orders have no settlement rows** (e.g. E14002); any one of them resolved as delivered would have
done it. `20260915000021` refuses that case with `dispute_never_settled` before any write, reading
"settled" from the rows settlement writes (new internal `order__was_settled(uuid)`: the `delivered` order
event or the six deterministic settlement keys), never from `delivered_at`. Proven through REST as the QA
admin on E14002 (HTTP 400, nothing written), and in `scripts/qa/f5-refund-paths-checked.test.sql` that a
settled disputed order (E14390) still resolves as delivered and the never-settled one still resolves as
cancelled. The admin order page translates the code (`apps/admin-web/src/components/orders/order-actions.ts`).
Closed; nothing further to do.

### [Money] F4 path search: `admin_issue_refund` has no status guard, so refund-then-deliver is live — 2026-09-16

The contract asked for every path that can refund an order which still goes on to `delivered`. Only two
functions write `orders.status = 'delivered'`: `runner_confirm_delivery` and `admin_resolve_dispute`. Of the
seven callers of `admin__refund_to_wallet`, five set a `cancelled_*` status in the same transaction
(`admin_cancel_order`, `vendor_respond_to_order` decline, `orders_auto_decline_stale`,
`customer_cancel_order`, `vendor_reject_order`) and `admin_resolve_dispute` sets `delivered` before it
refunds. The seventh, **`admin_issue_refund`, checks only that the amount does not exceed `total_kobo`** —
it refunds an order at any status, including `preparing` or `en_route`, which the rider then delivers. So
`settle__deferred_refunds` exists and `runner_confirm_delivery` calls it; proven with a rolled-back refund
at `picked_up` then delivery as the rider on E14076 (balanced, drift 0). `admin_issue_refund`'s guard is
unchanged: refunding a live order is a legitimate admin act.

### [Money] F4 guard is `margin earned OR delivered`, one arm wider than the contract — 2026-09-16

The contract says write the refund ledger row only when the order has a positive per-order ledger row.
`platform__write` refuses zero rows (`signed_kobo <> 0`), so a delivered order whose vendor commission,
service fee, runner commission and delivery margin are all zero has **no** ledger rows. Zero such orders
exist today, but F6 makes Eke Market Fresh's `exempt` real (E14674 has no `vendor_commission` row), so the
case is one zero-service-fee setting away. Under the contract's rule alone a refund on that delivered order
would get no ledger row and its next settlement check would fail. `admin__refund_to_wallet` therefore
writes the row when `v_take > 0 OR v_order.status = 'delivered'` (`20260915000020`, commented). The margin
arm is kept because it also covers a delivered order later disputed and resolved as cancelled, which still
carries the margin it earned. Supervisor: say if you want it narrowed.

### [Money] After F4, an admin refund on an UNPAID order is wallet money with no ledger row anywhere — 2026-09-16

`admin_issue_refund` caps the refund at `total_kobo` minus earlier refunds and never asks whether the order
was paid. On an unpaid order the "refund" is money Errand never received. Before F4 it at least appeared
as a negative `refund` ledger row; after F4 (correctly, for every paid undelivered order) it has none, so
the credit is invisible to the revenue page. Live today: **16 such rows, 16,000 kobo, all on
`cancelled_by_customer` orders, 0 with a ledger row** — every one is `scripts/qa/care-check.mjs` step 4's
idempotency probe (1,000 kobo on the unpaid order), so each care-check run adds one. Not fixed: it is
refund policy, not F4. What I would do: in `admin_issue_refund`, cap at what was actually paid (completed
`spend` rows plus captured intents) and raise `order_not_paid` on zero; a goodwill credit for an unpaid
order is `admin_adjust_wallet` with its own ledger source, not a refund. And move care-check's probe onto a
paid order.

### [Money] Four custom errands sit at `vendor_pending` with no vendor, and nothing moves them on — 2026-09-16

E14555, E14556, E14660 (paid) and E14672 (unpaid) are `type = 'custom_errand'`, `status = 'vendor_pending'`,
`vendor_id is null`, the oldest placed 2026-09-12. `orders_auto_decline_stale` filters
`o.vendor_id is not null`, and `vendor_respond_to_order` raises `forbidden` for them
(`vendor__lock_order`), so three customers' money has been held for four days. Dispatch's or the errand
build's territory, not F5's. Found while building the F5 fixture, which had to move stall orders back to
`vendor_pending` because no real one exists.

### [Money] Q20: over the cap, the invitee loses their welcome bonus too — 2026-09-16

The plan's shape — `{"applies": false, "why": "over_cap"}`, referral `ineligible` — withholds both sides.
The invitee did nothing to reach the referrer's cap and entered a valid code. Implemented as the contract
says. Product call: credit the invitee side and withhold only the referrer's reward. The cap counts only
the referrer's own `referral_credit` rows joined by `related_referral_id`, so that change would not change
what is counted.

### [Money] The F7 contract pointer is `02-CONTRACT.md:99`, not `:53` — 2026-09-16

`docs/vendor-build/02-CONTRACT.md:53` is the `vendor_entitlements` bullet; the `vendor_respond_to_order`
line the plan means is 99. Amended at 99.

### [Money] Two agents' QA runs share one rider and collide — 2026-09-16

`loop-end-to-end.mjs`, `care-check.mjs` and `f6-vendor-rate.mjs` all take rider index 4 (Kingsley Agu) from
`.qa/runner-credentials.json`. My first care-check run halted in step 10 with `already_on_delivery`
(E14681) because another agent's loop run had that rider mid-delivery at 11:38. Rerun clean. A parallel
build will keep hitting it; an env override for the rider index would end it.

### [Lifecycle] I committed a QA fixture to the live catalogue by running a rollback-only test directly, and cleaned it up — 2026-09-16

`scripts/qa/catalogue-reads.test.sql` inserts a `QA sold-out shelf item` into
`inventory_items` (line 56) and relies on `scripts/qa/migration-dry-run.mjs` to
roll it back. Its header says so; I ran it with `npx supabase db query --linked -f`
anyway, three times (about 01:28, 11:40 and 11:41 UTC on 2026-09-16). Each run
committed one zero-stock, `is_available = true` item on Eke Market Fresh, which
customers could see as a sold-out shelf line in the meantime. All three rows are
deleted (ids `11a15fbd…`, `17799c1a…`, `95753470…`; the table has only update
triggers, so the inserts wrote nothing else), and the test passes 14/14 under the
harness with no row left behind. What I would do: make every `*.test.sql` that
writes refuse to run outside the harness, for example a first statement
`do $$ begin if current_setting('qa.dry_run', true) is distinct from 'on' then raise exception 'run me through migration-dry-run.mjs'; end if; end $$;`
with the harness prepending `set local qa.dry_run = 'on';`. A warning in a header
is exactly as strong as it was this morning.

### [Lifecycle] "Reinstate" asks for `open`, which F1 now refuses for a stall that was never approved — 2026-09-16

`vendor-status-confirm.tsx` and both callers (`vendors-table.tsx:244`,
`vendor-header-actions.tsx:95`) reinstate a suspended stall straight to `open`.
After `20260915000010` that raises `kyc_not_approved` when the stall's KYC is not
approved (admin now shows it as a sentence, `apps/admin-web/src/lib/actions.ts`),
and for an approved stall it still bypasses the rule F2 set up — the owner
performs the act of opening. What I would do: reinstate to `closed`, with the
copy "visible again; the owner opens it". Not done here because it changes an ops
flow nobody decided on.

### [Lifecycle] No admin control moves a stall from `pending_review` to `closed` except approving its KYC again — 2026-09-16

The status menu offers only Suspend and Reinstate. So a stall approved with
"Approve without making the stall visible" is made visible by approving again on
the KYC tab with the box clear (`admin_review_kyc` accepts an already-approved
row). The checkbox's help text says exactly that. If ops wants a "Make visible"
action it must call `admin_set_vendor_status(…, 'closed')`, never update
`vendors` directly (plan F3 guard rail).

### [Lifecycle] `hours.platform_open/close` are displayed by nothing either — 2026-09-16

Q19 labels them "display only, not enforced" (`20260915000015`). Grepping every
app for `platform_open`/`platform_close` finds only `key-meta.ts`: no customer,
vendor or runner screen reads them. They are public settings a future screen
could show; today they do nothing at all. Either show them where a customer
decides to order, or drop them in a later settings sweep.

### [Lifecycle] The admin vendors list is wider than a 1280px viewport — 2026-09-16

`/vendors` at 1280×900 has `document.documentElement.scrollWidth` 1357: the
table's columns push the whole page 77px sideways (no inner scroll container
takes it). Visible in `reports/lifecycle/admin-vendors-row-menu-1280.png`, where
opening a row menu scrolls the page. Pre-existing; the F9 change only swapped a
menu item.

### [Lifecycle] The vendor "subscription has lapsed" banner is cramped at 360px — 2026-09-16

On `/onboarding` as Nkechi's Pot at 360px the banner puts a ~110px text column
beside the Renew button, eleven lines tall
(`reports/lifecycle/vendor-approved-closed-360.png`). Stacking the button under
the text below `sm` would fix it. Not touched.

### [Lifecycle] `RejectedBanner` still links `mailto:support@errand.ng` — 2026-09-16

`apps/vendor-pwa/src/components/onboarding/state-screens.tsx:123`. F15 (Apps)
replaces the vendor app's `mailto:` with the WhatsApp and phone links; this file
is one I edited for F2, so flagging it in case it is not on Apps' list. I did not
change it, to keep out of F15's way.

> **Apps, 2026-09-16:** done in F15 (`6a6f49e`): `RejectedBanner` takes the support
> links and draws "WhatsApp support or call …", or nothing when no channel is set.

### [Apps] The runner's `getKycFileUrl` has the same hole F13 closed on the vendor side — 2026-09-16

`apps/runner-pwa/src/app/(runner)/onboarding/_lib/actions.ts:52-62` takes `{ path: z.string().min(1) }`
and calls `createSignedUrl(input.path, 300)` on `runner-kyc` with no check that the path sits in the
caller's own folder. Storage RLS refuses a cross-rider read (`runner_owns_folder`,
`20260909000004_runner_kyc_profile.sql:143-145`), so it is a missing second lock, not an open door,
exactly as F13 was. The fix is the same guard: refuse unless `input.path` starts with the rider's id and a
`/`, and has no `..` segment. Not changed: F13 names the vendor action only.

### [Apps] Every step change in the vendor KYC wizard re-saves the step it leaves, and writes an audit row — 2026-09-16

`apps/vendor-pwa/src/components/onboarding/wizard.tsx:189,194`: `goNext` and `goToStep` call
`onBlurSave(current.key)`, which always calls `saveKycAnswer`, whether or not the answer changed. Each
call rewrites `vendor_kyc_answers.updated_at` and adds a `kyc.answer_saved` row through `vendor__audit`.
Seen during the F14 proof: two uploads produced three `kyc.answer_saved` rows per run, the third from
switching tabs. On a prepaid bundle it is also a round trip per tap. What I would do: persist only when
the value differs from the last saved one.

### [Apps] Seeded KYC file answers point at objects that do not exist — 2026-09-16

Uche Suya Spot and Ikenna Gas & Household carry `owner_id_document/nin.jpg` and `shop_photo/front.jpg`
answers, but `vendor-kyc` holds nothing under either folder (listed through the service role on
2026-09-16). `createSignedUrl` answers "Object not found", so the admin KYC tab's file links fail for
them, and the vendor wizard's new inline preview (F14) shows its quiet "We could not show this file"
line. Seed data, not a code defect: `scripts/seed-demo.mjs` should upload a placeholder image or not
write a file answer.

### [Apps] The runner account page tells a suspended rider to call support and gives no number — 2026-09-16

`apps/runner-pwa/src/app/(runner)/account/page.tsx:135`: "Call support if you think this is a
mistake." with no link. Not a placeholder (it prints nothing false), so outside F15's list. The runner
app now has `SupportChannels` (`components/oso/support-channels.tsx`) and `getSupportLinks`; the page
could draw the channels the way the rejected banner does.

### [Apps] admin-web's sidebar links `mailto:ops@errand.ng` and `mailto:feedback@errand.ng` — 2026-09-16

`apps/admin-web/src/components/app-sidebar.tsx:123-124`. Neither address is a setting, and nothing says
either mailbox exists. Admin-facing and outside F15 (vendor and runner apps only). One question for the
owner: do these mailboxes exist, or should the two items go?
